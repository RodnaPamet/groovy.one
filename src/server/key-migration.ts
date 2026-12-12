import { verifyEmailIndex, workspaceCrypto } from "./protection";
import { loadWorkspaceKey, provisionKeys } from "./workspace-keys";
import type { Transaction } from "./types";

const contactFields = [
  "name",
  "email",
  "phone",
  "company",
  "owner",
  "source",
  "notes",
] as const;
type Contact = { id: string; email_index: Uint8Array | null } & Record<
  `${(typeof contactFields)[number]}_enc`,
  Uint8Array
>;

// The offline upgrade holds exclusive locks. Bound memory while retaining
// a single rollback point for the key inventory, ciphertext and lookup index.
async function* batches<T extends { id: string }>(
  tx: Transaction,
  sql: string,
  workspace: string,
) {
  let after: string | null = null;
  while (true) {
    const { rows }: { rows: T[] } = await tx.query<T>(
      sql + " AND ($2::uuid IS NULL OR id > $2) ORDER BY id LIMIT 100",
      [workspace, after],
    );
    if (!rows.length) return;
    for (const row of rows) yield row;
    after = rows[rows.length - 1].id;
  }
}

async function migrateClient(tx: Transaction, root: Buffer, id: string) {
  await provisionKeys(tx, root, id);
  const old = workspaceCrypto(root, id);
  const current = await loadWorkspaceKey(tx, root, id, "records");
  for await (const row of batches<Contact>(
    tx,
    "SELECT * FROM crm.contact WHERE workspace_id=$1",
    id,
  )) {
    const email = old.open(row.id, "contact.email", row.email_enc);
    verifyEmailIndex(old, email, row.email_index);
    const fields = contactFields.map((field) => {
      const label = "contact." + field;
      const value =
        field === "email"
          ? email
          : old.open(row.id, label, row[`${field}_enc`]);
      return current.seal(row.id, label, value);
    });
    await tx.query(
      `UPDATE crm.contact SET name_enc=$3,email_enc=$4,phone_enc=$5,company_enc=$6,
      owner_enc=$7,source_enc=$8,notes_enc=$9,email_index=$10 WHERE workspace_id=$1 AND id=$2`,
      [id, row.id, ...fields, current.emailIndex(email)],
    );
  }
  for await (const row of batches<{ id: string; title_enc: Uint8Array }>(
    tx,
    "SELECT id,title_enc FROM crm.opportunity WHERE workspace_id=$1",
    id,
  )) {
    const title = old.open(row.id, "opportunity.title", row.title_enc);
    await tx.query(
      "UPDATE crm.opportunity SET title_enc=$3 WHERE workspace_id=$1 AND id=$2",
      [id, row.id, current.seal(row.id, "opportunity.title", title)],
    );
  }
  const support = await loadWorkspaceKey(tx, root, id, "support");
  const previousSupport = workspaceCrypto(root, "groovy.support.v1/" + id);
  for await (const row of batches<{ id: string; reason_enc: Uint8Array }>(
    tx,
    "SELECT id,reason_enc FROM iam.support_grant WHERE workspace_id=$1",
    id,
  )) {
    const reason = previousSupport.open(
      row.id,
      "support.reason",
      row.reason_enc,
    );
    await tx.query(
      "UPDATE iam.support_grant SET reason_enc=$3 WHERE workspace_id=$1 AND id=$2",
      [id, row.id, support.seal(row.id, "support.reason", reason)],
    );
  }
  const integration = await loadWorkspaceKey(tx, root, id, "integration");
  const previousIntegration = workspaceCrypto(
    root,
    "groovy.integration.v1/" + id,
  );
  const { rows } = await tx.query<{
    provider: string;
    binding_id: string;
    credential_revision: number;
    config_enc: Uint8Array;
    credentials_enc: Uint8Array;
  }>(
    "SELECT * FROM crm.integration WHERE workspace_id=$1 AND state<>'disconnected'",
    [id],
  );
  for (const row of rows) {
    const reseal = (name: string, value: Uint8Array) => {
      const label = "integration." + row.provider + "." + name;
      return integration.seal(
        row.binding_id,
        label,
        previousIntegration.open(row.binding_id, label, value),
      );
    };
    await tx.query(
      "UPDATE crm.integration SET config_enc=$3,credentials_enc=$4 WHERE workspace_id=$1 AND provider=$2",
      [
        id,
        row.provider,
        reseal("config", row.config_enc),
        reseal("credentials." + row.credential_revision, row.credentials_enc),
      ],
    );
  }
}

export async function migrateKeys(tx: Transaction, root: Buffer) {
  const { rows } = await tx.query<{ workspace_id: string }>(
    "SELECT workspace_id FROM crm.workspace",
  );
  for (const { workspace_id } of rows)
    await migrateClient(tx, root, workspace_id);

  // Reject legacy writers after cutover, including clients holding old sessions.
  for (const [table, columns] of [
    ["crm.contact", contactFields],
    ["crm.opportunity", ["title"]],
    ["crm.integration", ["config", "credentials"]],
    ["iam.support_grant", ["reason"]],
  ] as const) {
    for (const field of columns) {
      await tx.exec(`ALTER TABLE ${table} ADD CONSTRAINT ${field}_envelope
        CHECK (octet_length(${field}_enc)>=33 AND get_byte(${field}_enc,0)=2)`);
    }
  }
  await tx.exec(`ALTER TABLE crm.contact ADD CONSTRAINT scoped_email_digest
    CHECK (octet_length(email_index)=37 AND get_byte(email_index,0)=2)`);
}
