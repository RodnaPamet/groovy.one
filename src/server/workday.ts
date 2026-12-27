import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Transaction, Workspace } from "./types";
import type { WorkspaceCrypto } from "./protection";
import {
  coordinates,
  openItem,
  outcome,
  workSchema,
  type Row,
} from "./record-values";
import { CrmError } from "./validation";

const id = z.uuid().toLowerCase();
const date = z.iso.date();
const ref = { origin: id, revision: z.int().positive() };
const assignment = z.union([id, z.null()]);
const title = workSchema.shape.title;
const cmdSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("queue") }),
  z.strictObject({
    action: z.literal("zone"),
    zone: z
      .string()
      .refine(
        (v) => v === "UTC" || Intl.supportedValuesOf("timeZone").includes(v),
      ),
  }),
  z.strictObject({
    action: z.literal("create"),
    origin: id,
    contactId: id,
    dealId: id.nullable(),
    title,
    due: date.nullable(),
    owner: assignment,
  }),
  z.strictObject({ action: z.literal("assign"), ...ref, owner: assignment }),
  z.strictObject({ action: z.literal("snooze"), ...ref, due: date }),
  z.strictObject({
    action: z.literal("complete"),
    ...ref,
    result: outcome,
    next: z.strictObject({ origin: id, title, due: date }).optional(),
  }),
  z.strictObject({ action: z.literal("reopen"), ...ref }),
]);
type Work = z.infer<typeof workSchema>;
type Task = Work & {
  contactId: string;
  history: { at: Date; event: Work["event"]; result: Work["result"] }[];
};
function conflict(): never {
  throw new CrmError(
    409,
    "TASK_CONFLICT",
    "The task or linked record changed. Refresh and retry.",
  );
}
function denied(): never {
  throw new CrmError(
    403,
    "ACCESS_DENIED",
    "This assignment or action is unavailable.",
  );
}
export function localDay(zone: string, now: Date) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
export async function workPeople(
  tx: Transaction,
  w: string,
  actor: string,
  role: Workspace["role"],
  identity: WorkspaceCrypto,
) {
  const people = new Map([[actor, "You"]]);
  if (role === "admin") {
    await tx.exec("SET LOCAL ROLE access_user");
    const members = await tx.query<{
      id: string;
      user_id: string;
      email_enc: Uint8Array;
      source: "membership.email" | "staff.email";
    }>(
      `SELECT m.id,m.user_id,m.email_enc,'membership.email' AS source FROM iam.membership m JOIN iam.account a ON a.id=m.user_id
 WHERE m.workspace_id=$1 AND NOT m.revoked AND NOT a.disabled AND (m.role='editor' OR (m.role='admin' AND a.totp_enc IS NOT NULL))
 UNION ALL SELECT f.id,f.user_id,f.email_enc,'staff.email' FROM iam.staff f
 JOIN iam.assignment x ON x.staff_id=f.id AND x.agency_id=f.agency_id
 JOIN iam.account a ON a.id=f.user_id JOIN iam.agency g ON g.id=f.agency_id
 WHERE x.workspace_id=$1 AND x.role='editor' AND NOT f.revoked AND NOT a.disabled AND g.staff_enabled`,
      [w],
    );
    await tx.exec("SET LOCAL ROLE app_user");
    for (const m of members.rows)
      if (m.user_id !== actor)
        people.set(m.user_id, identity.open(m.id, m.source, m.email_enc));
  }
  return people;
}
export async function workday(
  tx: Transaction,
  w: string,
  actor: string,
  role: Workspace["role"],
  key: WorkspaceCrypto,
  identity: WorkspaceCrypto,
  body: unknown,
) {
  const parsed = cmdSchema.safeParse(body);
  if (!parsed.success)
    throw new CrmError(
      400,
      "INVALID_INPUT",
      "Check the task, date and outcome.",
    );
  const cmd = parsed.data;
  if (role === "viewer" && cmd.action !== "queue") denied();
  if (cmd.action === "zone") {
    if (role !== "admin") denied();
    await tx.query(
      "UPDATE crm.workspace SET time_zone=$2 WHERE workspace_id=$1",
      [w, cmd.zone],
    );
  }
  const people = await workPeople(tx, w, actor, role, identity);
  const first = new Map<string, Work>();
  const tasks = new Map<string, Task>();
  const { rows } = await tx.query<Row>(
    `SELECT r.* FROM crm.record_item r JOIN crm.contact c ON c.workspace_id=r.workspace_id AND c.id=r.contact_id WHERE r.workspace_id=$1 AND r.work_id IS NOT NULL ORDER BY r.revision,r.id`,
    [w],
  );
  for (const row of rows) {
    const item = openItem(key, row);
    // openItem validates encrypted work metadata against the indexed columns.
    const work = (item as { work: Work }).work;
    if (work.revision === 1) first.set(work.origin, work);
    const history = tasks.get(work.origin)?.history ?? [];
    history.push({
      at: row.created_at,
      event: work.event,
      result: work.result,
    });
    tasks.set(work.origin, { ...work, contactId: row.contact_id!, history });
  }
  async function append(contact: string, work: Work) {
    const row = {
      id: work.revision === 1 ? work.origin : randomUUID(),
      actor_id: actor,
      kind: "note" as const,
      contact_id: contact,
      company_id: null,
      restricted: false,
    };
    const value = [work.event, work.title, work.due, work.result]
      .filter(Boolean)
      .join(" · ");
    const payload = key.seal(
      coordinates(row),
      "record.payload",
      JSON.stringify({ kind: "note", value, work }),
    );
    const saved = await tx.query(
      `INSERT INTO crm.record_item(workspace_id,id,actor_id,kind,contact_id,restricted,payload_enc,work_id,revision,deal_id)
 SELECT $1,$2,$3,'note',$4,false,$5,$6,$7,$8
 WHERE EXISTS(SELECT FROM crm.contact WHERE workspace_id=$1 AND id=$4)
 AND ($8::uuid IS NULL OR EXISTS(SELECT FROM crm.opportunity WHERE workspace_id=$1 AND contact_id=$4 AND id=$8))
 ON CONFLICT DO NOTHING RETURNING id`,
      [
        w,
        row.id,
        actor,
        contact,
        payload,
        work.origin,
        work.revision,
        work.dealId,
      ],
    );
    if (!saved.rows.length) conflict();
  }
  if (cmd.action === "queue" || cmd.action === "zone") {
    const [client] = (
      await tx.query<{ time_zone: string }>(
        "SELECT time_zone FROM crm.workspace WHERE workspace_id=$1",
        [w],
      )
    ).rows;
    const today = localDay(client.time_zone, new Date());
    const ages = await tx.query<{ id: string; days: number }>(
      `SELECT o.id, greatest(0,$2::date-(h.changed_at AT TIME ZONE $3)::date) AS days FROM crm.opportunity o
 JOIN crm.contact c ON c.workspace_id=o.workspace_id AND c.id=o.contact_id
 JOIN crm.stage s ON s.workspace_id=o.workspace_id AND s.id=o.stage_id
 JOIN LATERAL (SELECT changed_at FROM crm.stage_change WHERE workspace_id=o.workspace_id AND opportunity_id=o.id ORDER BY version DESC LIMIT 1) h ON true
 WHERE o.workspace_id=$1 AND s.status='open'`,
      [w, today, client.time_zone],
    );
    const list = Array.from(tasks.values()).sort((a, b) =>
      (a.due ?? "").localeCompare(b.due ?? ""),
    );
    const next = new Map<string, string>();
    for (const t of list)
      if (t.dealId && t.due && !t.result && !next.has(t.dealId))
        next.set(t.dealId, t.origin);
    return {
      workspaceId: w,
      role,
      zone: client.time_zone,
      today,
      people: Object.fromEntries(people),
      tasks: list,
      open: ages.rows.map((d) => ({
        ...d,
        next: next.get(d.id) ?? null,
      })),
    };
  }
  if ("owner" in cmd && cmd.owner && !people.has(cmd.owner)) denied();
  const current = tasks.get(cmd.origin);
  if (cmd.action === "create") {
    const { origin, contactId, dealId, title, due, owner } = cmd;
    if (current) {
      if (
        current.contactId !== contactId ||
        current.dealId !== dealId ||
        first.get(origin)!.due !== due ||
        first.get(origin)!.owner !== owner ||
        current.title !== title
      )
        conflict();
      return { origin, replay: true };
    }
    await append(contactId, {
      origin,
      revision: 1,
      dealId,
      title,
      due,
      owner,
      result: null,
      event: due ? "scheduled" : "note",
    });
    return { origin, replay: false };
  }
  if (
    !current ||
    current.revision !== cmd.revision ||
    !current.due ||
    Boolean(current.result) !== (cmd.action === "reopen")
  )
    conflict();
  const { contactId, history, ...work } = current;
  if (role !== "admin" && work.owner && work.owner !== actor) denied();
  work.revision++;
  switch (cmd.action) {
    case "assign":
      work.event = "assigned";
      work.owner = cmd.owner;
      break;
    case "snooze":
      if (cmd.due <= current.due) conflict();
      work.event = "snoozed";
      work.due = cmd.due;
      break;
    case "reopen":
      work.event = "reopened";
      work.result = null;
      break;
    case "complete":
      work.event = "completed";
      work.result = cmd.result;
      if (cmd.next) {
        if (work.owner && !people.has(work.owner)) denied();
        await append(contactId, {
          ...cmd.next,
          revision: 1,
          owner: work.owner,
          dealId: work.dealId,
          event: "scheduled",
          result: null,
        });
      }
  }
  await append(contactId, work);
  return { origin: work.origin, revision: work.revision };
}
