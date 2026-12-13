import { verifyKey } from "./key-binding";
import {
  verifyEmailIndex,
  workspaceCrypto,
  type WorkspaceCrypto,
  type Purpose,
} from "./protection";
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
  cursor: "id" | "slot" = "id",
) {
  let after: string | null = null;
  while (true) {
    const { rows }: { rows: T[] } = await tx.query<T>(
      sql +
        ` AND ($2::uuid IS NULL OR ${cursor} > $2) ORDER BY ${cursor} LIMIT 100`,
      [workspace, after],
    );
    if (!rows.length) return;
    for (const row of rows) yield row;
    after = rows[rows.length - 1].id;
  }
}

type Keys = Record<Purpose, WorkspaceCrypto>;

async function active(
  tx: Transaction,
  root: Buffer,
  id: string,
): Promise<Keys> {
  return {
    records: await loadWorkspaceKey(tx, root, id, "records"),
    integration: await loadWorkspaceKey(tx, root, id, "integration"),
    support: await loadWorkspaceKey(tx, root, id, "support"),
  };
}

// A read-only second pass authenticates every stored value and lookup digest.
// Migration 009 predates Runway. Only rotation visits the task table.
async function walk(
  tx: Transaction,
  id: string,
  source: Keys,
  includeTasks: boolean,
  target?: Keys,
) {
  let checked = 0;
  const old = source.records;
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
      return target?.records.seal(row.id, label, value);
    });
    checked++;
    if (!target) continue;
    await tx.query(
      `UPDATE crm.contact SET name_enc=$3,email_enc=$4,phone_enc=$5,company_enc=$6,
      owner_enc=$7,source_enc=$8,notes_enc=$9,email_index=$10 WHERE workspace_id=$1 AND id=$2`,
      [id, row.id, ...fields, target.records.emailIndex(email)],
    );
  }
  for await (const row of batches<{ id: string; title_enc: Uint8Array }>(
    tx,
    "SELECT id,title_enc FROM crm.opportunity WHERE workspace_id=$1",
    id,
  )) {
    const title = old.open(row.id, "opportunity.title", row.title_enc);
    checked++;
    if (!target) continue;
    await tx.query(
      "UPDATE crm.opportunity SET title_enc=$3 WHERE workspace_id=$1 AND id=$2",
      [id, row.id, target.records.seal(row.id, "opportunity.title", title)],
    );
  }
  for await (const row of batches<{ id: string; reason_enc: Uint8Array }>(
    tx,
    "SELECT id,reason_enc FROM iam.support_grant WHERE workspace_id=$1",
    id,
  )) {
    const reason = source.support.open(
      row.id,
      "support.reason",
      row.reason_enc,
    );
    checked++;
    if (!target) continue;
    await tx.query(
      "UPDATE iam.support_grant SET reason_enc=$3 WHERE workspace_id=$1 AND id=$2",
      [id, row.id, target.support.seal(row.id, "support.reason", reason)],
    );
  }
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
      const clear = source.integration.open(row.binding_id, label, value);
      return target?.integration.seal(row.binding_id, label, clear);
    };
    const config = reseal("config", row.config_enc);
    const credentials = reseal(
      "credentials." + row.credential_revision,
      row.credentials_enc,
    );
    checked++;
    if (target)
      await tx.query(
        "UPDATE crm.integration SET config_enc=$3,credentials_enc=$4 WHERE workspace_id=$1 AND provider=$2",
        [id, row.provider, config, credentials],
      );
  }
  if (includeTasks) {
    for await (const row of batches<{ id: string; task_enc: Uint8Array }>(
      tx,
      "SELECT slot AS id,task_enc FROM crm.runway_render WHERE workspace_id=$1 AND task_enc IS NOT NULL",
      id,
      "slot",
    )) {
      const task = source.integration.open(
        row.id,
        "integration.runway.task",
        row.task_enc,
      );
      checked++;
      if (target)
        await tx.query(
          "UPDATE crm.runway_render SET task_enc=$3 WHERE workspace_id=$1 AND slot=$2",
          [
            id,
            row.id,
            target.integration.seal(row.id, "integration.runway.task", task),
          ],
        );
    }
  }
  return checked;
}

// Bootstrap principal only. The caller must commit or roll back this entire
// transaction. NOWAIT refuses a competing maintenance operation or busy tables.
export async function rotateWorkspace(
  tx: Transaction,
  root: Buffer,
  id: string,
  expected: number,
) {
  await tx.exec(`LOCK TABLE crm.workspace_key, crm.contact, crm.opportunity,
    crm.integration, crm.runway_render, iam.support_grant, jobs.outbox
    IN ACCESS EXCLUSIVE MODE NOWAIT`);
  await verifyKey(tx, root, true);
  const old = await active(tx, root, id);
  const changed = await tx.query(
    `UPDATE crm.workspace_key SET status='retired'
     WHERE workspace_id=$1 AND generation=$2 AND status='active'
       AND (SELECT count(*) FROM pg_trigger WHERE tgfoid='crm.check_generation()'::regprocedure
         AND tgname='active_generation' AND tgenabled='O')=5 RETURNING purpose`,
    [id, expected],
  );
  if (changed.rows.length !== 3)
    throw Error("Unexpected active generation or missing write fence");
  await provisionKeys(tx, root, id, expected + 1);
  const current = await active(tx, root, id);
  const rewritten = await walk(tx, id, old, true, current);
  const verified = await walk(tx, id, current, true);
  if (rewritten !== verified) throw Error("Rotation census changed");
  return { generation: expected + 1, verified };
}

export async function migrateKeys(tx: Transaction, root: Buffer) {
  const { rows } = await tx.query<{ workspace_id: string }>(
    "SELECT workspace_id FROM crm.workspace",
  );
  for (const { workspace_id: id } of rows) {
    await provisionKeys(tx, root, id);
    await walk(
      tx,
      id,
      {
        records: workspaceCrypto(root, id),
        integration: workspaceCrypto(root, "groovy.integration.v1/" + id),
        support: workspaceCrypto(root, "groovy.support.v1/" + id),
      },
      false,
      await active(tx, root, id),
    );
  }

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
