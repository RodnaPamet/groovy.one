import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { digest, newToken, totp } from "../../src/server/credentials";
import type { CrmStore } from "../../src/server/store";

// Enroll through the same local setup record and TOTP flow as a new operator.
// Each test owns a fresh data directory. No shared bootstrap key or account.
export async function registerOwner(
  store: CrmStore,
  directory: string,
): Promise<string> {
  const code = newToken();
  await writeFile(
    join(directory, "setup.json"),
    JSON.stringify({
      hash: digest(code),
      expiresAt: Date.now() + 30 * 60_000,
    }),
    { mode: 0o600, flag: "wx" },
  );
  const { data } = await store.session("", { action: "prepare", code });
  const { secret, setup } = data as { secret: string; setup: string };
  assert.match(secret, /^[A-Z2-7]{32}$/);
  const registration = {
    action: "register",
    code,
    email: "owner@example.test",
    password: newToken(),
    otp: totp(secret, Math.floor(Date.now() / 30_000)),
  };
  if (setup === "upgrade") {
    await assert.rejects(store.session("", { ...registration, sample: true }), {
      code: "INVALID_INPUT",
    });
  }
  const { token } = await store.session(
    "",
    setup === "initial" ? { ...registration, sample: true } : registration,
  );
  assert.ok(token);
  return token;
}
