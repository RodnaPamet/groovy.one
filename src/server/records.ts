import { pageContacts } from "./crm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Transaction, Workspace } from "./types";
import { CrmError } from "./validation";
import type { WorkspaceCrypto } from "./protection";
import {
  coordinates,
  filterSchema,
  indexes,
  itemSchema,
  openItem,
  restricted,
  type Filter,
  type Row,
} from "./record-values";

const id = z.uuid().toLowerCase();
const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("detail"), contactId: id }),
  z.strictObject({
    action: z.enum(["search", "export"]),
    filter: filterSchema,
    after: id.optional(),
  }),
  z.strictObject({ action: z.literal("remove"), id }),
  z.strictObject({
    action: z.literal("add"),
    item: itemSchema,
    contactId: id.optional(),
    companyId: id.optional(),
    companyName: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .regex(/^[^\0]+$/)
      .optional(),
  }),
]);
export type RecordCommand = z.infer<typeof command>;
function invalid(): never {
  throw new CrmError(
    400,
    "INVALID_RECORD",
    "Check the record details, field type and international phone format.",
  );
}
function missing(): never {
  throw new CrmError(
    404,
    "RECORD_MISSING",
    "Record unavailable in this workspace.",
  );
}

async function companies(
  tx: Transaction,
  workspace: string,
  crypto: WorkspaceCrypto,
) {
  const { rows } = await tx.query<{ id: string; name_enc: Uint8Array }>(
    "SELECT id,name_enc FROM crm.company WHERE workspace_id=$1 ORDER BY created_at DESC,id",
    [workspace],
  );
  return rows.map((row) => ({
    id: row.id,
    name: crypto.open(row.id, "company.name", row.name_enc),
  }));
}

// Only equality predicates and immutable seek keys are allowed here. A missing
// value is an anti-join against visible fields in the requested namespace.
async function page(
  tx: Transaction,
  workspace: string,
  crypto: WorkspaceCrypto,
  filter: Filter,
  after?: string,
) {
  const [label, match] = indexes(crypto, filter);
  const params: unknown[] = [workspace, after ?? null];
  const bind = (value: unknown) => "$" + params.push(value);
  let condition = "TRUE";
  if (filter.kind !== "all") {
    const kind = bind(filter.kind);
    const where = `SELECT FROM crm.record_item r WHERE r.workspace_id=c.workspace_id AND r.contact_id=c.id AND r.kind=${kind}`;
    if (filter.kind === "field") {
      const field = `${where} AND r.label_index=${bind(label)} AND r.restricted=${bind(filter.restricted)}`;
      condition =
        filter.value === undefined
          ? `NOT EXISTS(${field})`
          : `EXISTS(${field} AND r.value_index=${bind(match)})`;
    } else if (filter.kind === "link") {
      condition = `EXISTS(${where} AND r.company_id=${bind(filter.companyId)})`;
    } else {
      const index = bind(match);
      const extra = `EXISTS(${where} AND r.value_index=${index})`;
      condition =
        filter.kind === "tag"
          ? extra
          : `c.id IN (
             SELECT id FROM crm.contact WHERE workspace_id=$1 AND ${filter.kind}_index=${index}
             UNION ALL SELECT contact_id FROM crm.record_item WHERE workspace_id=$1
               AND kind=${kind} AND value_index=${index})`;
    }
  }
  const { rows } = await tx.query<{ id: string; name_enc: Uint8Array }>(
    `
   SELECT c.id,c.name_enc FROM crm.contact c WHERE c.workspace_id=$1
   AND ($2::uuid IS NULL OR (c.created_at,c.id)<(SELECT created_at,id FROM crm.contact WHERE workspace_id=$1 AND id=$2))
   AND ${condition} ORDER BY c.created_at DESC,c.id DESC LIMIT 11`,
    params,
  );
  const ids = rows.slice(0, 10).map((row) => row.id);
  return {
    ids,
    next: rows.length > 10 ? ids[9] : null,
    rows: rows.slice(0, 10),
  };
}

export async function recordRequest(
  tx: Transaction,
  workspace: string,
  actor: string,
  role: Workspace["role"],
  crypto: WorkspaceCrypto,
  body: unknown,
) {
  const parsed = command.safeParse(body);
  if (!parsed.success) invalid();
  const cmd = parsed.data;
  const write = cmd.action === "remove" || cmd.action === "add";
  const admin =
    cmd.action === "export" ||
    (cmd.action === "add" && restricted(cmd.item)) ||
    (cmd.action === "search" && restricted(cmd.filter));
  if ((write && role === "viewer") || (admin && role !== "admin"))
    throw new CrmError(
      403,
      "ACCESS_DENIED",
      "Your role does not allow this action.",
    );
  if (cmd.action === "remove") {
    const removed = await tx.query(
      "DELETE FROM crm.record_item WHERE workspace_id=$1 AND id=$2 AND kind<>'note' RETURNING id",
      [workspace, cmd.id],
    );
    if (!removed.rows.length) missing();
    return { ok: true };
  }
  if (cmd.action === "add") {
    const { item, companyName, companyId, contactId } = cmd;
    if (
      (item.kind === "view") !== !contactId ||
      (item.kind === "link"
        ? !!companyId === !!companyName
        : !!(companyId || companyName))
    )
      invalid();
    const company = companyName ? randomUUID() : (companyId ?? null);
    if (companyName)
      await tx.query(
        "INSERT INTO crm.company(workspace_id,id,name_enc) VALUES ($1,$2,$3)",
        [
          workspace,
          company,
          crypto.seal(company!, "company.name", companyName),
        ],
      );
    const row = {
      id: randomUUID(),
      actor_id: actor,
      kind: item.kind,
      contact_id: contactId ?? null,
      company_id: company,
      restricted: restricted(item),
    };
    const payload = crypto.seal(
      coordinates(row),
      "record.payload",
      JSON.stringify(item),
    );
    const added = await tx.query(
      `INSERT INTO crm.record_item(workspace_id,id,actor_id,kind,contact_id,company_id,restricted,payload_enc,label_index,value_index)
     SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10
     WHERE ($5::uuid IS NULL OR EXISTS(SELECT FROM crm.contact WHERE workspace_id=$1 AND id=$5))
       AND ($6::uuid IS NULL OR EXISTS(SELECT FROM crm.company WHERE workspace_id=$1 AND id=$6))
     ON CONFLICT DO NOTHING RETURNING id`,
      [
        workspace,
        row.id,
        actor,
        item.kind,
        row.contact_id,
        company,
        row.restricted,
        payload,
        ...indexes(crypto, item),
      ],
    );
    if (!added.rows.length)
      throw new CrmError(
        409,
        "RECORD_CONFLICT",
        "The entry already exists or a linked record is unavailable.",
      );
    return { id: row.id };
  }
  if (cmd.action === "detail") {
    const { rows: stages } = await tx.query<{ stage: string; at: Date }>(
      `
      SELECT s.name AS stage,h.changed_at AS at FROM crm.opportunity o JOIN crm.stage_change h
        ON o.workspace_id=h.workspace_id AND o.id=h.opportunity_id
      JOIN crm.stage s ON s.workspace_id=h.workspace_id AND s.id=h.to_stage
      WHERE o.is_primary AND o.workspace_id=$1 AND o.contact_id=$2 AND EXISTS(SELECT FROM crm.contact WHERE workspace_id=$1 AND id=$2) ORDER BY h.version DESC`,
      [workspace, cmd.contactId],
    );
    if (!stages.length) missing();
    const { rows } = await tx.query<Row>(
      "SELECT * FROM crm.record_item WHERE workspace_id=$1 AND contact_id=$2 ORDER BY created_at DESC,id",
      [workspace, cmd.contactId],
    );
    return {
      stages,
      companies: await companies(tx, workspace, crypto),
      items: rows.map((r) => ({
        id: r.id,
        companyId: r.company_id,
        at: r.created_at,
        item: openItem(crypto, r),
      })),
    };
  }
  const { ids, next, rows } = await page(
    tx,
    workspace,
    crypto,
    cmd.filter,
    cmd.after,
  );
  if (cmd.action === "export") {
    const result = await tx.query<Row>(
      "SELECT * FROM crm.record_item WHERE workspace_id=$1 AND contact_id=ANY($2::uuid[]) AND kind='field' ORDER BY id",
      [workspace, ids],
    );
    return {
      next,
      records: rows.map((row) => ({
        id: row.id,
        name: crypto.open(row.id, "contact.name", row.name_enc),
        fields: result.rows
          .filter((r) => r.contact_id === row.id)
          .map((r) => openItem(crypto, r)),
      })),
    };
  }
  const views = await tx.query<Row>(
    "SELECT * FROM crm.record_item WHERE workspace_id=$1 AND kind='view' ORDER BY created_at DESC,id",
    [workspace],
  );
  return {
    ids,
    contacts: await pageContacts(tx, workspace, crypto, ids),
    next,
    companies: await companies(tx, workspace, crypto),
    views: views.rows.map((row) => ({
      id: row.id,
      item: openItem(crypto, row),
    })),
  };
}
