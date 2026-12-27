import { randomBytes, randomUUID } from "node:crypto";
import { routing, configureRoute } from "./routing";
import type { WorkspaceCrypto } from "./protection";
import { z } from "zod";
import { crmRepository, pageContacts } from "./crm";
import { identityPoints } from "./imports";
import { loadWorkspaceKey } from "./workspace-keys";
import {
  definition,
  answers,
  touchSchema,
  type Touch,
  type Inquiry,
  type Field,
} from "../features/forms/schema";
import { encrypt, decrypt } from "./protection";
import { wrappingKey } from "./workspace-keys";
import { CrmError } from "./validation";
import type { Transaction } from "./types";

const command = z.discriminatedUnion("action", [
  configureRoute,
  z.strictObject({
    action: z.literal("screen"),
    id: z.uuid(),
    result: z.enum(["released", "discarded"]),
  }),
  z.strictObject({ action: z.literal("retry") }),
  z.strictObject({ action: z.literal("read") }),
  z.strictObject({ action: z.literal("inbox") }),
  z.strictObject({ action: z.literal("process") }),
  z.strictObject({
    action: z.literal("resolve"),
    id: z.uuid(),
    contactId: z.uuid(),
  }),
  z.strictObject({
    action: z.literal("publish"),
    previous: z.uuid().nullable(),
    form: definition,
  }),
  z.strictObject({ action: z.literal("withdraw"), previous: z.uuid() }),
]);
type Release = {
  workspace_id: string;
  id: string;
  version: number;
  consent_version: number;
  active: boolean;
  schema_enc: Uint8Array;
  wrapped: Uint8Array;
};
function context(
  row: Pick<Release, "workspace_id" | "id" | "version" | "consent_version">,
  purpose: string,
) {
  return Buffer.from(
    JSON.stringify([
      "hosted-v1",
      row.workspace_id,
      row.id,
      row.version,
      row.consent_version,
      purpose,
    ]),
  );
}
function open(root: Buffer, row: Release) {
  const key = decrypt(wrappingKey(root), context(row, "key"), row.wrapped);
  const schema = definition.parse(
    JSON.parse(decrypt(key, context(row, "schema"), row.schema_enc).toString()),
  );
  return {
    key,
    form: {
      ...schema,
      id: row.id,
      version: row.version,
      consentVersion: row.consent_version,
      active: row.active,
    },
  };
}
async function lock(tx: Transaction, id: string) {
  await tx.query("SELECT pg_advisory_xact_lock(17413,hashtext($1))", [id]);
}
export async function forms(
  tx: Transaction,
  w: string,
  root: Buffer,
  body: unknown,
  actor: string,
  identity: WorkspaceCrypto,
) {
  const parsed = command.safeParse(body);
  if (!parsed.success)
    throw new CrmError(
      400,
      "INVALID_FORM",
      "Check the title, consent and contact fields.",
    );
  const cmd = parsed.data;
  if (
    cmd.action === "screen" ||
    cmd.action === "retry" ||
    cmd.action === "configureRoute" ||
    cmd.action === "inbox" ||
    cmd.action === "process" ||
    cmd.action === "resolve"
  )
    return inbox(tx, w, root, actor, cmd, identity);
  const [last] = (
    await tx.query<Release>(
      "SELECT * FROM crm.hosted_form WHERE workspace_id=$1 ORDER BY version DESC LIMIT 1",
      [w],
    )
  ).rows;
  const previous = last ? open(root, last).form : null;
  if (cmd.action === "read") return { form: previous };
  if (
    cmd.previous !== (previous?.id ?? null) ||
    (cmd.action === "withdraw" && !previous?.active)
  )
    throw new CrmError(
      409,
      "STALE_FORM",
      "The form changed. Reload before publishing.",
    );
  if (previous?.active) {
    await lock(tx, previous.id);
    await tx.query(
      "UPDATE crm.hosted_form SET active=false WHERE workspace_id=$1 AND id=$2",
      [w, previous.id],
    );
  }
  if (cmd.action === "withdraw")
    return { form: { ...previous, active: false } };
  const row = {
    workspace_id: w,
    id: randomUUID(),
    version: (previous?.version ?? 0) + 1,
    consent_version:
      (previous?.consentVersion ?? 0) +
      Number(cmd.form.consent !== previous?.consent),
  };
  const key = randomBytes(32);
  const wrapped = encrypt(wrappingKey(root), context(row, "key"), key);
  const schema = encrypt(
    key,
    context(row, "schema"),
    Buffer.from(JSON.stringify(cmd.form)),
  );
  await tx.query(
    "INSERT INTO crm.hosted_form(workspace_id,id,version,consent_version,wrapped,schema_enc) VALUES($1,$2,$3,$4,$5,$6)",
    [w, row.id, row.version, row.consent_version, wrapped, schema],
  );
  return {
    form: {
      ...cmd.form,
      id: row.id,
      version: row.version,
      consentVersion: row.consent_version,
      active: true,
    },
  };
}
// No session, tenant argument, identity role or workspace record-key access.
export async function intake(
  tx: Transaction,
  root: Buffer,
  id: string,
  body: unknown,
) {
  await tx.exec("SET LOCAL ROLE app_user");
  await tx.query("SELECT set_config('app.form_id',$1,true)", [id]);
  await lock(tx, id);
  const [row] = (
    await tx.query<Release>(
      "SELECT * FROM crm.hosted_form WHERE id=$1 AND active",
      [id],
    )
  ).rows;
  if (!row)
    throw new CrmError(
      410,
      "EXPIRED",
      "This form has expired. Request a new link.",
    );
  const { form, key } = open(root, row);
  if (body === undefined) return form;
  const parsed = answers(form)
    .extend({
      submissionId: z.uuid().toLowerCase(),
      touch: touchSchema.optional(),
      website: z.string().max(512).optional(),
    })
    .safeParse(body);
  if (!parsed.success)
    throw new CrmError(
      400,
      "INVALID_ANSWERS",
      "Check the required fields and consent.",
    );
  const { submissionId, touch, website, ...values } = parsed.data;
  const message = "message" in values ? String(values.message) : "";
  const held =
    Boolean(website?.trim()) ||
    (message.match(/https?:\/\//gi)?.length ?? 0) >= 3;
  // Unknown references cannot redirect traffic or participate in attribution.
  const source = touch?.ref && touch.ref !== id ? null : (touch ?? null);
  const receipt = randomUUID();
  const sealed = encrypt(
    key,
    context(row, receipt + ":" + submissionId),
    Buffer.from(JSON.stringify({ values, source })),
  );
  const inserted = await tx.query(
    "INSERT INTO crm.form_receipt(workspace_id,id,form_id,payload_enc,submission_id,tracking_id,screening) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
    [
      row.workspace_id,
      receipt,
      row.id,
      sealed,
      submissionId,
      source?.ref ?? null,
      held ? "held" : "clear",
    ],
  );
  // Only a new receipt consumes a slot. The publication lock serializes
  // window changes, and throwing here rolls back the receipt too.
  if (inserted.affectedRows) {
    const charged = await tx.query(
      `INSERT INTO crm.intake_window AS v(workspace_id,form_id,used) VALUES($1,$2,1)
      ON CONFLICT(workspace_id,form_id) DO UPDATE SET
      used=CASE WHEN v.opened_at<=excluded.opened_at-interval '60 seconds' THEN 1 ELSE v.used+1 END,
      opened_at=CASE WHEN v.opened_at<=excluded.opened_at-interval '60 seconds' THEN excluded.opened_at ELSE v.opened_at END
      WHERE v.used<60 OR v.opened_at<=excluded.opened_at-interval '60 seconds' RETURNING used`,
      [row.workspace_id, row.id],
    );
    if (!charged.rows.length)
      throw new CrmError(
        429,
        "INTAKE_BUSY",
        "Please wait a minute and try again.",
      );
  }
  return { accepted: true };
}

type Entry = Release & {
  receipt: string;
  submission_id: string | null;
  received_at: Date;
  payload_enc: Uint8Array;
  contact_id: string | null;
  decision: string;
  screening: string;
};
type Action =
  | { action: "screen"; id: string; result: "released" | "discarded" }
  | z.infer<typeof configureRoute>
  | { action: "process" | "inbox" | "retry" }
  | { action: "resolve"; id: string; contactId: string };
async function inbox(
  tx: Transaction,
  w: string,
  root: Buffer,
  actor: string,
  cmd: Action,
  identity: WorkspaceCrypto,
) {
  if (
    process.env.GROOVY_RECEIPT_ONLY === "1" &&
    ["process", "retry", "resolve"].includes(cmd.action)
  )
    throw new CrmError(
      503,
      "PROCESSING_PAUSED",
      "Processing is paused. New submissions are still saved.",
    );
  if (cmd.action === "screen") {
    const review = await tx.query(
      "UPDATE crm.form_receipt SET screening=$3,reviewed_by=$4,reviewed_at=clock_timestamp() WHERE workspace_id=$1 AND id=$2 AND screening='held' RETURNING id",
      [w, cmd.id, cmd.result, actor],
    );
    if (!review.rows.length)
      throw new CrmError(409, "STALE_REVIEW", "Refresh the inquiry inbox.");
  }
  const key = await loadWorkspaceKey(tx, root, w, "records");
  const { rows } = await tx.query<Entry>(
    `
 SELECT f.*, r.id AS receipt,r.submission_id,r.received_at,r.payload_enc,r.contact_id,r.decision,r.screening
 FROM crm.form_receipt r JOIN crm.hosted_form f ON f.workspace_id=r.workspace_id AND f.id=r.form_id
 WHERE r.workspace_id=$1 AND r.payload_enc IS NOT NULL AND r.decision<>'blocked' AND r.screening<>'discarded'
 ORDER BY r.received_at,r.id`,
    [w],
  );
  const { settings, claim } = await routing(tx, w, actor, key, identity, cmd);
  const entries: Inquiry[] = [];
  const touches = new Map<string, { first: Touch; last: Touch }>();
  let resolved = false;
  for (const row of rows) {
    const { key: releaseKey, form } = open(root, row);
    const binding = row.submission_id
      ? row.receipt + ":" + row.submission_id
      : row.receipt;
    const raw = JSON.parse(
      decrypt(releaseKey, context(row, binding), row.payload_enc).toString(),
    );
    const values = answers(form).parse(
      row.submission_id ? raw.values : raw,
    ) as Partial<Record<Field, string>>;
    const touch: Touch | null = row.submission_id ? raw.source : null;
    const email = values.email ?? "",
      phone = values.phone ?? "";
    let { contact_id: contactId, decision } = row;
    if (row.screening === "held") decision = "quarantine";
    let candidates: { id: string; name: string }[] = [];
    if (!contactId) {
      const points = await identityPoints(tx, w, key, root, { email, phone });
      const ids = [...new Set(points?.map((p) => p.id))];
      candidates = (await pageContacts(tx, w, key, ids)).map(
        ({ id, name }) => ({ id, name }),
      );
      const resolve = cmd.action === "resolve" && cmd.id === row.receipt;
      if (resolve || (cmd.action === "process" && decision === "pending")) {
        if (resolve) {
          if (
            decision !== "review" ||
            !candidates.some((c) => c.id === cmd.contactId)
          )
            throw new CrmError(
              409,
              "STALE_MATCH",
              "Review the current matching contacts.",
            );
          contactId = cmd.contactId;
          decision = "resolved";
          resolved = true;
        } else if (!points) decision = "blocked";
        else if (!ids.length) {
          const person = await crmRepository(tx, w, key).save(
            {
              name: (values.name || values.company || email || phone).slice(
                0,
                140,
              ),
              email,
              phone,
              company: values.company,
              source: "Hosted form",
            },
            new Date(),
            actor,
          );
          contactId = person.id;
          decision = "new";
        } else if (
          ids.length === 1 &&
          (!email || points.some((p) => p.kind === "email")) &&
          (!phone || points.some((p) => p.kind === "phone"))
        ) {
          contactId = ids[0];
          decision = "matched";
        } else decision = "review";
        await tx.query(
          "UPDATE crm.form_receipt SET decision=$3,contact_id=$4,processed_by=$5,processed_at=clock_timestamp() WHERE workspace_id=$1 AND id=$2",
          [w, row.receipt, decision, contactId, actor],
        );
      }
      if (!points) continue;
    }
    // Rebuild touch snapshots in receipt order, including late resolutions.
    if (contactId && touch)
      touches.set(contactId, {
        first: touches.get(contactId)?.first ?? touch,
        last: touch,
      });
    const chain = contactId ? touches.get(contactId) : undefined;
    const route = contactId
      ? await claim(row.receipt, row.received_at, contactId, decision)
      : undefined;
    entries.push({
      assignment: route
        ? {
            owner: route.owner_id,
            deal: route.deal_id,
            due: route.due_at.toISOString(),
            reason: route.reason,
            alert: route.alerted_at?.toISOString() ?? null,
            assigned: route.assigned_at?.toISOString() ?? null,
          }
        : null,
      id: row.receipt,
      submissionId: row.submission_id ?? row.receipt,
      at: row.received_at.toISOString(),
      decision,
      contactId,
      formVersion: form.version,
      consentVersion: form.consentVersion,
      consent: form.consent,
      answers: values,
      candidates: decision === "review" ? candidates : [],
      touch,
      first: chain?.first ?? null,
      last: chain?.last ?? null,
    });
  }
  if (cmd.action === "resolve" && !resolved)
    throw new CrmError(409, "STALE_MATCH", "This inquiry has changed.");
  return { settings, entries: entries.reverse() };
}
