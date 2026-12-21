import { hkdfSync, randomBytes } from "node:crypto";
import { decrypt, encrypt, recordCrypto, type Purpose } from "./protection";
import type { Transaction } from "./types";

// Local substitute for KMS. Never accept a key ID or context from request data.
export function wrappingKey(root: Buffer) {
  if (root.length !== 32) throw Error("Invalid wrapping key");
  return Buffer.from(
    hkdfSync("sha256", root, "groovy.one", "workspace-key/local-v1", 32),
  );
}
function context(id: string, purpose: Purpose, generation: number) {
  return Buffer.from(
    JSON.stringify(["groovy.one", "local-v1", id, purpose, generation]),
  );
}

export async function provisionKeys(
  tx: Transaction,
  root: Buffer,
  id: string,
  generation = 1,
) {
  const kek = wrappingKey(root);
  for (const purpose of ["records", "integration", "support"] as const) {
    const dek = randomBytes(32);
    try {
      const wrapped = encrypt(kek, context(id, purpose, generation), dek);
      await tx.query(
        "INSERT INTO crm.workspace_key(workspace_id,purpose,generation,wrapping_key,status,wrapped) VALUES($1,$2,$3,'local-v1','active',$4)",
        [id, purpose, generation, wrapped],
      );
    } finally {
      dek.fill(0);
    }
  }
}

export async function loadWorkspaceKey(
  tx: Transaction,
  root: Buffer,
  id: string,
  purpose: Purpose,
) {
  const {
    rows: [row],
  } = await tx.query<{ wrapped: Uint8Array; generation: number }>(
    "SELECT generation,wrapped FROM crm.workspace_key WHERE workspace_id=$1 AND purpose=$2 AND status='active' AND wrapping_key='local-v1'",
    [id, purpose],
  );
  if (!row) throw Error("Workspace key unavailable");
  const dek = decrypt(
    wrappingKey(root),
    context(id, purpose, row.generation),
    row.wrapped,
  );
  try {
    return recordCrypto(dek, id, purpose, row.generation);
  } finally {
    dek.fill(0);
  }
}
