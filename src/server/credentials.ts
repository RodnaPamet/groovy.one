import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { CrmError } from "./validation";

// Fixed scrypt parameters limit memory use to about 32 MiB per derivation.
// Encoded hashes identify the profile but never supply cost parameters.
const cost = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const profile = `scrypt$${cost.N}$${cost.r}$${cost.p}$`;
const derive = promisify(scrypt) as (
  password: string, salt: Buffer, length: number, options: typeof cost,
) => Promise<Buffer>;

function validPassword(password: string): boolean {
  if (typeof password !== "string" || password.length > 256 || !password.isWellFormed()) return false;
  const length = Array.from(password).length;
  return length >= 12 && length <= 128;
}

export async function hashPassword(password: string): Promise<string> {
  if (!validPassword(password)) {
    throw new CrmError(400, "INVALID_PASSWORD", "Use a password of 12 to 128 characters.");
  }
  const salt = randomBytes(16);
  const key = await derive(password, salt, 32, cost);
  return profile + salt.toString("hex") + "$" + key.toString("hex");
}

export async function checkPassword(password: string, hash: string): Promise<boolean> {
  if (!validPassword(password)) return false;
  const parts = typeof hash === "string" && hash.startsWith(profile)
    ? /^([a-f0-9]{32})\$([a-f0-9]{64})$/.exec(hash.slice(profile.length))
    : null;
  // Missing accounts and malformed hashes still incur the full derivation cost.
  const salt = parts ? Buffer.from(parts[1], "hex") : Buffer.alloc(16);
  const expected = parts ? Buffer.from(parts[2], "hex") : Buffer.alloc(32);
  const actual = await derive(password, salt, 32, cost);
  return timingSafeEqual(actual, expected) && parts !== null;
}

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function newSecret(): string {
  // 32 independent, uniformly distributed 5-bit values encode 160 bits.
  return Array.from(randomBytes(32), (byte) => alphabet[byte & 31]).join("");
}

function invalidCode(): never {
  throw new CrmError(401, "INVALID_TOTP", "Enter a valid, unused authenticator code.");
}

function decodeSecret(secret: string): Buffer {
  if (typeof secret !== "string" || !/^[A-Z2-7]{32}$/.test(secret)) invalidCode();
  const bytes = Buffer.alloc(20);
  let buffer = 0, bits = 0, offset = 0;
  for (const char of secret) {
    buffer = (buffer << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[offset++] = (buffer >>> bits) & 255;
    }
  }
  return bytes;
}

// RFC 6238, SHA-1, six digits. The caller supplies the 30-second step number.
export function totp(secret: string, step: number): string {
  if (!Number.isSafeInteger(step) || step < 0) invalidCode();
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", decodeSecret(secret)).update(counter).digest();
  const value = mac.readUInt32BE(mac[19] & 15) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, "0");
}

// Store the returned step atomically with the session, only if still newer
// than the persisted step. Pass -1 when authenticating for the first time.
export function verifyTotp(secret: string, code: string, previousStep: number, now = Date.now()): number {
  if (typeof code !== "string" || !/^[0-9]{6}$/.test(code)) invalidCode();
  if (!Number.isSafeInteger(previousStep) || previousStep < -1 || !Number.isSafeInteger(now) || now < 0) invalidCode();
  const current = Math.floor(now / 30_000);
  const supplied = Buffer.from(code);
  let matched = -1;
  for (let step = Math.max(0, current - 1); step <= current + 1; step++) {
    if (timingSafeEqual(supplied, Buffer.from(totp(secret, step)))) matched = step;
  }
  if (matched <= previousStep) invalidCode();
  return matched;
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function digest(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
