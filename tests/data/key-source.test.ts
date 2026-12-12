import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  chmod,
  link,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { test, type TestContext } from "node:test";
import { loadKey } from "../../src/server/key-source";

async function setup(t: TestContext) {
  const prior = process.env.GROOVY_MASTER_KEY_FILE;
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "groovy-key-source-"),
  );
  t.after(async () => {
    if (prior === undefined) delete process.env.GROOVY_MASTER_KEY_FILE;
    else process.env.GROOVY_MASTER_KEY_FILE = prior;
    await rm(root, { recursive: true, force: true });
  });
  delete process.env.GROOVY_MASTER_KEY_FILE;
  const data = join(root, "store");
  const keys = join(root, "store-keys");
  await mkdir(data);
  await mkdir(keys);
  return {
    root,
    data,
    keys,
    local: join(data, "master.key"),
    external: join(keys, "root.key"),
  };
}

test("fresh local roots are private, stable and never substituted for a lost or malformed key", async (t) => {
  const { data, local } = await setup(t);
  const created = await loadKey(data);
  assert.equal(created.length, 32);
  assert.deepEqual(await readFile(local), created);
  if (process.platform !== "win32")
    assert.equal((await stat(local)).mode & 0o777, 0o600);
  assert.deepEqual(await loadKey(data), created);
  const bad = created.subarray(0, 31);
  await writeFile(local, bad);
  await assert.rejects(loadKey(data), /Invalid demo master.key/);
  assert.deepEqual(await readFile(local), bad);
  await unlink(local);
  await mkdir(join(data, "pgdata"));
  await writeFile(join(data, "pgdata", "PG_VERSION"), "17");
  await assert.rejects(
    loadKey(data),
    /Restore the demo master.key before opening this database/,
  );
  await assert.rejects(stat(local), { code: "ENOENT" });
  await assert.rejects(loadKey(join(data, "pgdata", "PG_VERSION")), {
    code: "ENOTDIR",
  });
});

test("configured roots are exact raw bytes and missing files never create local replacements", async (t) => {
  const { data, external, local } = await setup(t);
  process.env.GROOVY_MASTER_KEY_FILE = external;
  await assert.rejects(loadKey(data), { code: "ENOENT" });
  for (const length of [0, 31, 33, 64]) {
    const bytes = randomBytes(length);
    await writeFile(external, bytes, { mode: 0o600 });
    await assert.rejects(loadKey(data), /exactly 32 bytes/);
    assert.deepEqual(await readFile(external), bytes);
  }
  const root = randomBytes(32);
  await writeFile(external, root);
  assert.deepEqual(await loadKey(data), root);
  if (process.platform !== "win32") {
    for (const mode of [0o640, 0o604, 0o700]) {
      await chmod(external, mode);
      await assert.rejects(loadKey(data), /0400 or 0600/);
    }
    await chmod(external, 0o400);
    assert.deepEqual(await loadKey(data), root);
  }
  await assert.rejects(stat(local), { code: "ENOENT" });
  await writeFile(local, root, { mode: 0o600 });
  await assert.rejects(loadKey(data), /Both GROOVY_MASTER_KEY_FILE/);
  await unlink(local);
  if (process.platform !== "win32") {
    await symlink(join(data, "absent"), local);
    await assert.rejects(loadKey(data), /Both GROOVY_MASTER_KEY_FILE/);
  }
});

test("path validation rejects project, data, public, alias and non-file sources", async (t) => {
  const { root, data, keys, local, external } = await setup(t);
  for (const path of [
    "",
    "relative.key",
    data + sep + ".." + sep + "store-keys" + sep + "root.key",
  ]) {
    process.env.GROOVY_MASTER_KEY_FILE = path;
    await assert.rejects(loadKey(data), /absolute, normalized/);
  }
  for (const path of [
    join(process.cwd(), "stored.key"),
    join(data, "nested", "key"),
    join(root, "Public", "nested", "key"),
  ]) {
    process.env.GROOVY_MASTER_KEY_FILE = path;
    await assert.rejects(loadKey(data), /outside the project/);
  }
  process.env.GROOVY_MASTER_KEY_FILE = keys;
  await assert.rejects(loadKey(data), /regular file|EISDIR/);
  await writeFile(external, randomBytes(32), { mode: 0o600 });
  if (process.platform !== "win32") {
    await symlink(external, join(root, "key-link"));
    await symlink(keys, join(root, "link"), "dir");
    for (const path of [
      join(root, "key-link"),
      join(root, "link", "root.key"),
    ]) {
      process.env.GROOVY_MASTER_KEY_FILE = path;
      await assert.rejects(loadKey(data), /symbolic links/);
    }
    await link(external, join(data, "second-key"));
    process.env.GROOVY_MASTER_KEY_FILE = external;
    await assert.rejects(loadKey(data), /no other links/);
  }
  await assert.rejects(stat(local), { code: "ENOENT" });
});
