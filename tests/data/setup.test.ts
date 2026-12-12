import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { digest, newToken } from "../../src/server/credentials";
import { setupKind } from "../../src/server/setup";

async function temporary(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "groovy-setup-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function run(dir: string, ...args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", ...args], {
    encoding: "utf8",
    env: { ...process.env, GROOVY_DATA_DIR: dir },
  });
}

test("the operator can rotate agency enrollment independently of initial setup", async (t) => {
  const dir = await temporary(t);
  const initial = run(dir, "scripts/setup.mts");
  assert.equal(initial.status, 0, initial.stderr);
  const initialHash = digest(initial.stdout.split(/\r?\n/)[1]);
  const file = join(dir, "agency-setup.json");

  async function issue() {
    const start = Date.now();
    const result = run(dir, "scripts/setup.mts", "--agency");
    assert.equal(result.status, 0, result.stderr);
    const [instructions, code, privacy] = result.stdout.trim().split(/\r?\n/);
    assert.match(instructions, /agency owner setup code within 30 minutes/);
    assert.match(code, /^[\w-]{43}$/);
    assert.match(privacy, /setup:agency/);
    const stored = JSON.parse(await readFile(file, "utf8"));
    assert.deepEqual(Object.keys(stored).sort(), ["expiresAt", "hash"]);
    assert.equal(stored.hash, digest(code));
    assert.ok(
      stored.expiresAt >= start + 1_800_000 &&
        stored.expiresAt <= Date.now() + 1_800_000,
    );
    if (process.platform !== "win32")
      assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.deepEqual((await readdir(dir)).sort(), [
      "agency-setup.json",
      "setup.json",
    ]);
    assert.equal(await setupKind(dir, initialHash), "initial");
    assert.equal(await setupKind(dir, stored.hash), "agency");
    return stored.hash;
  }

  const first = await issue();
  if (process.platform !== "win32") await chmod(file, 0o644);
  assert.notEqual(await issue(), first);
  assert.equal(await setupKind(dir, first), null);
});

test("imports and invalid arguments never issue a setup code", async (t) => {
  const dir = await temporary(t);
  const imported = run(
    dir,
    "--input-type=module",
    "--eval",
    "await import('./scripts/setup.mts')",
  );
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(imported.stdout, "");
  for (const args of [
    ["--unknown"],
    ["--agency", "extra"],
    ["--agency", "--agency"],
  ]) {
    const result = run(dir, "scripts/setup.mts", ...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /Usage: tsx scripts\/setup\.mts/);
  }
  assert.deepEqual(await readdir(dir), []);
});

test("failed publication does not print the token or leave a temporary file", async (t) => {
  const dir = await temporary(t);
  await mkdir(join(dir, "agency-setup.json"));
  const result = run(dir, "scripts/setup.mts", "--agency");
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, "");
  assert.deepEqual(await readdir(dir), ["agency-setup.json"]);
});

test("setup verification fails closed for absent, malformed or expired records", async (t) => {
  const dir = await temporary(t);
  const hash = digest(newToken());
  const expiresAt = Date.now() + 60_000;
  assert.equal(await setupKind(dir, hash), null);
  for (const invalid of [
    "broken json",
    "null",
    "[]",
    "{}",
    JSON.stringify({ hash, expiresAt: String(expiresAt) }),
    JSON.stringify({ hash, expiresAt: Date.now() }),
    JSON.stringify({ hash, expiresAt: Date.now() + 3_600_000 }),
    JSON.stringify({ hash, expiresAt, role: "admin" }),
    JSON.stringify({ hash: "bad", expiresAt }),
    JSON.stringify({ hash: digest(newToken()), expiresAt }),
  ]) {
    await writeFile(join(dir, "agency-setup.json"), invalid);
    assert.equal(await setupKind(dir, hash), null);
  }
  const valid = JSON.stringify({ hash, expiresAt });
  await writeFile(join(dir, "agency-setup.json"), valid);
  assert.equal(await setupKind(dir, "bad"), null);
  assert.equal(await setupKind(dir, hash), "agency");
  await writeFile(join(dir, "setup.json"), valid);
  assert.equal(await setupKind(dir, hash), "initial");
  await writeFile(join(dir, "setup.json"), "{");
  assert.equal(await setupKind(dir, hash), "agency");
});
