import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmod, mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  checkPassword, digest, hashPassword, newSecret, newToken, totp, verifyTotp,
} from "../../src/server/credentials";

test("password verification distinguishes exact input, salts independent hashes and refuses malformed records", async () => {
  const password = "  пример ☕  ";
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.match(first, /^scrypt\$32768\$8\$3\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.notEqual(first.split("$")[4], second.split("$")[4]);
  assert.equal(first.includes(password), false);
  assert.equal(await checkPassword(password, first), true);
  assert.equal(await checkPassword("  пример 🍵  ", first), false);
  assert.equal(await checkPassword(password.trim(), first), false);
  assert.equal(await checkPassword(password, ""), false);
  assert.equal(await checkPassword(password, first.slice(0, -1)), false);
  assert.equal(await checkPassword(password, first.replace("32768", "65536")), false);
});

test("enrollment counts Unicode characters and never silently truncates or replaces malformed text", async () => {
  const maximum = "🌻".repeat(128);
  assert.equal(await checkPassword(maximum, await hashPassword(maximum)), true);
  for (const password of ["", "🌻".repeat(11), "a".repeat(129), maximum + "x", "a".repeat(20) + "\ud800"]) {
    await assert.rejects(hashPassword(password), { status: 400, code: "INVALID_PASSWORD" });
  }
});

// RFC 6238 Appendix B uses 8 digits. The six-digit authenticator profile
// keeps the last six digits of each SHA-1 vector, including leading zeroes.
const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const invalidTotp = { status: 401, code: "INVALID_TOTP" };

test("TOTP matches all six SHA-1 vectors and accepts the initial counter", () => {
  const vectors: [number, string][] = [
    [59, "287082"], [1111111109, "081804"], [1111111111, "050471"],
    [1234567890, "005924"], [2000000000, "279037"], [20000000000, "353130"],
  ];
  for (const [seconds, code] of vectors) {
    const step = Math.floor(seconds / 30);
    assert.equal(totp(secret, step), code);
    assert.equal(verifyTotp(secret, code, -1, seconds * 1000), step);
  }
  assert.equal(verifyTotp(secret, "755224", -1, 0), 0);
});

test("TOTP tolerates one step of clock skew and rejects replay and older counters", () => {
  const now = 1234567890 * 1000;
  const step = now / 30_000;
  assert.equal(verifyTotp(secret, totp(secret, step - 1), -1, now), step - 1);
  assert.equal(verifyTotp(secret, totp(secret, step), step - 1, now), step);
  assert.equal(verifyTotp(secret, totp(secret, step + 1), step, now), step + 1);
  for (const offset of [-2, 2]) {
    assert.throws(() => verifyTotp(secret, totp(secret, step + offset), -1, now), invalidTotp);
  }
  for (const used of [step, step + 1]) {
    assert.throws(() => verifyTotp(secret, totp(secret, step), used, now), invalidTotp);
  }
});

test("TOTP enforces a valid secret, six digits and a well-defined time and replay counter", () => {
  const generated = newSecret();
  assert.match(generated, /^[A-Z2-7]{32}$/);
  assert.notEqual(newSecret(), generated);
  const step = Math.floor(Date.now() / 30_000);
  assert.equal(verifyTotp(generated, totp(generated, step), -1), step);
  for (const bad of [secret.slice(1), secret + "=", "0".repeat(32)]) {
    assert.throws(() => totp(bad, step), invalidTotp);
  }
  for (const bad of ["", "28708", "2870820", "287O82", " 287082"]) {
    assert.throws(() => verifyTotp(secret, bad, -1, 59000), invalidTotp);
  }
  for (const bad of [-2, 1.5, NaN, Infinity]) {
    assert.throws(() => totp(secret, bad), invalidTotp);
    assert.throws(() => verifyTotp(secret, "287082", bad, 59000), invalidTotp);
    assert.throws(() => verifyTotp(secret, "287082", -1, bad), invalidTotp);
  }
});

test("opaque tokens use 256 random bits and SHA-256 digests", () => {
  const token = newToken();
  assert.match(token, /^[a-zA-Z0-9_-]{43}$/);
  assert.equal(Buffer.from(token, "base64url").length, 32);
  assert.notEqual(token, newToken());
  assert.equal(digest("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("setup prints a single code and atomically replaces its private hash file on reissue", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "groovy-setup-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "setup.json");
  async function issue() {
    const start = Date.now();
    const output = execFileSync(process.execPath, ["--import", "tsx", "scripts/setup.mts"], {
      encoding: "utf8", env: { ...process.env, GROOVY_DATA_DIR: dir },
    });
    const codes = output.split(/\r?\n/).filter((line) => /^[\w-]{43}$/.test(line));
    assert.equal(codes.length, 1);
    const record = JSON.parse(await readFile(file, "utf8"));
    assert.deepEqual(Object.keys(record).sort(), ["expiresAt", "hash"]);
    assert.equal(record.hash, digest(codes[0]));
    assert.ok(record.expiresAt >= start + 1_800_000 && record.expiresAt <= Date.now() + 1_800_000);
    assert.deepEqual(await readdir(dir), ["setup.json"]);
    if (process.platform !== "win32") assert.equal((await stat(file)).mode & 0o777, 0o600);
    return record.hash;
  }
  const first = await issue();
  if (process.platform !== "win32") await chmod(file, 0o644);
  assert.notEqual(await issue(), first);
});
