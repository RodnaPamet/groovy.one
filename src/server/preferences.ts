import { marker } from "./imports";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Transaction } from "./types";
import type { WorkspaceCrypto } from "./protection";
import { CrmError } from "./validation";
import { pageContacts } from "./crm";
import { normalizePhone, openItem, type Row } from "./record-values";
import {
  openPreference,
  sealPreference,
  pointIndex,
  type PreferenceRow,
  type Point,
  type Scope,
} from "./preference-values";

const contactId = z.uuid();
const mailbox = z.email();
const scope = {
  contactId,
  sender: z.enum(["main", "branch"]),
  purpose: z.enum(["marketing", "reminders"]),
};
const point = z.strictObject({
  channel: z.enum(["email", "sms"]),
  value: z.string().min(1).max(254),
});
const proof = {
  revision: z.int().nonnegative(),
  evidence: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,95}$/),
  policy: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/),
};
const input = z.discriminatedUnion("action", [
  z.strictObject({
    ...scope,
    action: z.literal("check"),
    point: point.optional(),
    compareRevision: z.int().nonnegative().optional(),
  }),
  z.strictObject({
    ...scope,
    ...proof,
    point,
    action: z.enum(["grant", "withdraw", "suppress", "resolve"]),
  }),
  z.strictObject({ contactId, ...proof, action: z.literal("erasure") }),
  z.strictObject({ contactId, action: z.literal("export") }),
]);

type Event = ReturnType<typeof openPreference> & {
  kind: PreferenceRow["kind"];
  revision: number;
  at: string;
};
type Reason =
  "erasure" | "suppressed" | "withdrawn" | "unknown" | "eligible" | "missing";
export type PreferenceView = {
  points: Point[];
  selected: Point | null;
  revision: number;
  checkedAt: string;
  sender: Scope["sender"];
  purpose: Scope["purpose"];
  decisionRevision: number | null;
  comparison?: {
    revision: number;
    reason: Reason;
    decisionRevision: number | null;
  };
  reason: Reason;
  eligible: boolean;
  history: Event[];
  hiddenCount: number;
};

type Opened = { own: boolean; event: Event };

// Compare only the ledger as it stood at the requested revision. Current
// workspace access and destination ownership are mandatory even for review.
function decide(
  events: Opened[],
  target: (Point & Scope) | null,
  revision: number,
) {
  let blocked: number | null = null;
  let permission: "unknown" | "eligible" | "withdrawn" = "unknown";
  let decisionRevision: number | null = null;
  for (const { own, event } of events) {
    if (event.revision > revision) break;
    const t = event.target;
    if (!t)
      return { reason: "erasure" as const, decisionRevision: event.revision };
    if (!target || target.channel !== t.channel || target.value !== t.value)
      continue;
    if (event.kind === "suppress") {
      blocked = event.revision;
    } else if (event.kind === "resolve") {
      // A resolution never revives an earlier grant.
      blocked = null;
      permission = "unknown";
      decisionRevision = event.revision;
    } else if (target.sender === t.sender && target.purpose === t.purpose) {
      if (event.kind === "withdraw") {
        permission = "withdrawn";
        decisionRevision = event.revision;
      } else if (own) {
        permission = "eligible";
        decisionRevision = event.revision;
      }
    }
  }
  if (blocked !== null)
    return { reason: "suppressed" as const, decisionRevision: blocked };
  return {
    reason: target ? permission : ("missing" as const),
    decisionRevision,
  };
}

export async function preferences(
  tx: Transaction,
  workspace: string,
  actor: string,
  key: WorkspaceCrypto,
  body: unknown,
  root: Buffer,
) {
  const parsed = input.safeParse(body);
  if (!parsed.success)
    throw new CrmError(
      400,
      "INVALID_INPUT",
      "Choose a valid preference and use reference IDs for evidence and policy.",
    );
  const request = parsed.data;
  const { contactId: id, action } = request;
  const [contact] = await pageContacts(tx, workspace, key, [id]);
  if (!contact)
    throw new CrmError(404, "CONTACT_NOT_FOUND", "Contact not found.");
  const points: Point[] = [];
  function add(kind: "email" | "phone", text: string) {
    const value =
      kind === "phone" ? normalizePhone(text) : text.trim().toLowerCase();
    const channel = kind === "phone" ? "sms" : "email";
    // Contact storage accepts legacy free-form values. Only expose single
    // addresses and unambiguous international numbers for permission checks.
    if (channel === "email" && !mailbox.safeParse(value).success) return;
    if (
      value &&
      !points.some((p) => p.channel === channel && p.value === value)
    )
      points.push({ value, channel });
  }
  add("email", contact.email);
  add("phone", contact.phone);
  const extra = await tx.query<Row>(
    "SELECT * FROM crm.record_item WHERE workspace_id=$1 AND contact_id=$2 AND kind IN ('email','phone') ORDER BY created_at,id",
    [workspace, id],
  );
  for (const row of extra.rows) {
    const item = openItem(key, row);
    if (item.kind === "email" || item.kind === "phone")
      add(item.kind, item.value);
  }
  const requested = "point" in request ? request.point : undefined;
  const selected = requested
    ? points.find(
        (p) => p.value === requested.value && p.channel === requested.channel,
      )
    : (points[0] ?? null);
  if (selected === undefined)
    throw new CrmError(
      409,
      "POINT_CHANGED",
      "Reload the saved contact points.",
    );
  const target =
    selected && "sender" in request
      ? { ...selected, sender: request.sender, purpose: request.purpose }
      : null;

  // Read the latest state under the same identity lock as imports and contact edits.
  const {
    rows: [clock],
  } = await tx.query<{ stamp: Date; revision: number }>(
    "SELECT clock_timestamp() AS stamp,coalesce(max(revision),0)::int AS revision FROM crm.preference_event WHERE workspace_id=$1",
    [workspace],
  );
  const { rows } = await tx.query<PreferenceRow>(
    "SELECT * FROM crm.preference_event WHERE workspace_id=$1 AND (contact_id=$2 OR point_index=$3) ORDER BY revision",
    [workspace, id, pointIndex(key, target)],
  );
  const events = rows.map((row) => ({
    own: row.contact_id === id,
    event: {
      ...openPreference(key, row),
      kind: row.kind,
      revision: row.revision,
      at: row.created_at.toISOString(),
    },
  }));
  // Keep the protected ledger intact when a point is removed. Neither the
  // view nor a new download can recover its old address or proof reference.
  const history: Event[] = [];
  let hiddenCount = 0;
  for (const { own, event } of events) {
    if (!own) continue;
    const dest = event.target;
    if (
      dest &&
      !points.some((p) => p.channel === dest.channel && p.value === dest.value)
    ) {
      hiddenCount++;
      continue;
    }
    history.push(event);
  }
  history.reverse();
  const revision = clock.revision;
  if (action === "export")
    return {
      workspace,
      contactId: id,
      exportedAt: clock.stamp.toISOString(),
      history,
      hiddenCount,
    };
  const current = decide(events, target, revision);
  if (action === "check") {
    const past = request.compareRevision;
    if (past !== undefined && (!request.point || past > revision))
      throw new CrmError(
        400,
        "INVALID_COMPARISON",
        "Choose a saved destination and an existing preference revision.",
      );
    const comparison =
      past === undefined
        ? undefined
        : { revision: past, ...decide(events, target, past) };
    return {
      points,
      selected,
      revision,
      sender: request.sender,
      purpose: request.purpose,
      checkedAt: clock.stamp.toISOString(),
      history,
      hiddenCount,
      ...current,
      comparison,
      eligible: current.reason === "eligible",
    } satisfies PreferenceView;
  }
  if (request.revision !== revision)
    throw new CrmError(
      409,
      "PREFERENCE_CHANGED",
      "Reload preferences to review the latest changes.",
    );
  if (current.reason === "erasure")
    throw new CrmError(
      409,
      "ERASURE_PENDING",
      "This contact is awaiting erasure review.",
    );
  if (action === "grant" && current.reason === "suppressed")
    throw new CrmError(
      409,
      "SUPPRESSED",
      "Resolve this destination's suppression before collecting fresh consent.",
    );
  if (action === "resolve" && current.reason !== "suppressed")
    throw new CrmError(
      409,
      "NO_SUPPRESSION",
      "This destination has no active suppression.",
    );
  const row = {
    id: randomUUID(),
    contact_id: id,
    actor_id: actor,
    kind: action,
    revision: clock.revision + 1,
    created_at: clock.stamp,
  };
  const exclusions = new Set<string>();
  if (action === "erasure") {
    // Capture current and previously recorded points. An intervening edit
    // must not allow a new source to recreate the original destination.
    function exclude(p: Point) {
      const hash = marker(
        root,
        workspace,
        p.channel === "email" ? "email" : "phone",
        p.value,
      );
      if (hash) exclusions.add(hash);
    }
    points.forEach(exclude);
    for (const { event, own } of events)
      if (own && event.target) exclude(event.target);
  }
  const values = sealPreference(key, row, {
    target,
    evidence: request.evidence,
    policy: request.policy,
  });
  await tx.query(
    `INSERT INTO crm.preference_event(workspace_id,id,contact_id,actor_id,kind,revision,created_at,point_index,payload_enc,exclusions)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::text[])`,
    [
      workspace,
      row.id,
      id,
      actor,
      action,
      row.revision,
      row.created_at,
      ...values,
      [...exclusions],
    ],
  );
  await tx.query(
    `INSERT INTO jobs.outbox(workspace_id,kind,contact_id,opportunity_id,revision,actor_id,request_id)
   VALUES ($1,'preference.changed',$2,$3,$4,$5,current_setting('app.request_id')::uuid)`,
    [workspace, id, contact.opportunity.id, row.revision, actor],
  );
  return { revision: row.revision };
}
