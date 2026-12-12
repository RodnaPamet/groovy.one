import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Transaction } from "./types";
import { workspaceCrypto } from "./protection";

type Binding = { salt: Uint8Array; verifier: Uint8Array };

function verifier(key: Buffer, salt: Uint8Array) {
  return createHmac("sha256", key)
    .update("groovy.one/key-binding/v1\0")
    .update(salt)
    .digest();
}

function mismatch(): never {
  throw new Error(
    "Master key verification failed. Restore the original key for this database.",
  );
}

// A legacy install can have contacts before owner setup, or accounts without contacts.
// Check both encryption contexts when present. Never return plaintext or underlying
// cryptographic errors to the caller.
async function checkLegacy(tx: Transaction, key: Buffer) {
  const {
    rows: [account],
  } = await tx.query<{ id: string; email_enc: Uint8Array }>(
    "SELECT id, email_enc FROM iam.account ORDER BY id LIMIT 1",
  );
  const {
    rows: [contact],
  } = await tx.query<{
    workspace_id: string;
    id: string;
    name_enc: Uint8Array;
  }>(
    "SELECT workspace_id, id, name_enc FROM crm.contact ORDER BY workspace_id, id LIMIT 1",
  );
  try {
    if (account) {
      workspaceCrypto(key, "groovy.identity.v1").open(
        account.id,
        "account.email",
        account.email_enc,
      );
    }
    if (contact) {
      workspaceCrypto(key, contact.workspace_id).open(
        contact.id,
        "contact.name",
        contact.name_enc,
      );
    }
  } catch {
    mismatch();
  }
}

// Bootstrap-only operation, before switching to app_user. Serializing the first
// binding prevents a second startup from accepting another key for an empty DB.
export async function verifyKey(
  tx: Transaction,
  key: Buffer,
  readonly = false,
): Promise<void> {
  if (key.length !== 32) mismatch();
  if (!readonly)
    await tx.exec("LOCK TABLE iam.key_binding IN SHARE ROW EXCLUSIVE MODE");
  const {
    rows: [binding],
  } = await tx.query<Binding>(
    "SELECT salt, verifier FROM iam.key_binding WHERE singleton",
  );
  if (binding) {
    if (
      binding.salt.length !== 32 ||
      binding.verifier.length !== 32 ||
      !timingSafeEqual(verifier(key, binding.salt), binding.verifier)
    ) {
      mismatch();
    }
    return;
  }

  if (readonly) mismatch();
  await checkLegacy(tx, key);
  const salt = randomBytes(32);
  await tx.query(
    "INSERT INTO iam.key_binding (salt, verifier) VALUES ($1, $2)",
    [salt, verifier(key, salt)],
  );
}
