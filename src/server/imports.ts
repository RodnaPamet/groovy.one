import { createHash, createHmac, randomUUID } from "node:crypto";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { z } from "zod";
import type { Transaction, Contact } from "./types";
import { crmRepository, pageContacts } from "./crm";
import type { WorkspaceCrypto } from "./protection";
import { recordRequest } from "./records";
import { normalizePhone, phoneIndex } from "./record-values";
import {
  aliasIndex,
  openReceipt,
  sealReceipt,
  type Entry,
  type Decision,
} from "./import-receipt";
import { CrmError, validateContact } from "./validation";

const rowSchema = z.strictObject({
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  company: z.string(),
  external: z.string(),
  malformed: z.boolean(),
});
const inputSchema = z.strictObject({
  source: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[^\0]+$/)
    .toLowerCase(),
  region: z.enum(["US", "GB", "BG", "DE", "FR", "AU", "CA", "INT"]),
  rows: z.array(rowSchema).min(1).max(100),
});
const requestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("preview"), input: inputSchema }),
  z.strictObject({
    action: z.literal("commit"),
    input: inputSchema,
    stamp: z.string(),
    choices: z.array(z.string()).max(100),
  }),
]);
export type ImportInput = z.infer<typeof inputSchema>;
type InputRow = ImportInput["rows"][number];
type Survivor = Pick<
  Contact,
  "id" | "version" | "name" | "email" | "phone" | "company"
> & { matches: string[]; allowed: boolean };
export type PreviewRow = {
  ordinal: number;
  normalized?: { email: string; phone: string };
  state: "new" | "invalid" | "review" | "waiting" | Decision;
  reason: string;
  candidates: Survivor[];
  separate: boolean;
  addEmail: boolean;
  addPhone: boolean;
};
export type Preview = { rows: PreviewRow[]; stamp: string };

function normalize(raw: InputRow, region: ImportInput["region"]) {
  const value = {
    name: raw.name.trim().normalize("NFC"),
    company: raw.company.trim().normalize("NFC"),
    external: raw.external.trim(),
    email: raw.email.trim().toLowerCase(),
    phone: raw.phone.trim(),
  };
  if (raw.malformed) return { value, error: "Wrong number of columns" };
  if (value.external.length > 160 || value.external.includes("\0"))
    return { value, error: "Invalid source ID" };
  if (value.phone) {
    const phone = parsePhoneNumberFromString(value.phone, {
      defaultCountry: region === "INT" ? undefined : region,
      extract: false,
    });
    if (!phone?.isPossible() || phone.ext)
      return { value, error: "Invalid phone for this region" };
    value.phone = phone.number;
  }
  if (!value.external && !value.email && !value.phone)
    return { value, error: "Missing source ID, email or phone" };
  try {
    validateContact(
      {
        name: value.name,
        email: value.email,
        phone: value.phone,
        company: value.company,
      },
      false,
    );
  } catch {
    return { value, error: "Check name, email and field lengths" };
  }
  return { value, error: "" };
}
type Person = ReturnType<typeof normalize>["value"];

// The import and interactive writers share this lock so that a new match
// cannot appear between checking a preview and writing the survivor.
export async function lockIdentities(
  tx: Transaction,
  workspace: string,
  exclusive = false,
) {
  // Ordinary edits remain concurrent with each other and use optimistic versions.
  const lock = exclusive
    ? "pg_advisory_xact_lock"
    : "pg_advisory_xact_lock_shared";
  await tx.query(`SELECT ${lock}(17412,hashtext($1))`, [workspace]);
}

// Deletion markers must survive records-key rotation without retaining a
// reversible address. A root replacement requires migrating this namespace.
export function marker(
  root: Buffer,
  workspace: string,
  kind: "email" | "phone",
  text: string,
) {
  const value =
    kind === "email" ? text.trim().toLowerCase() : normalizePhone(text);
  if (!value) return null;
  return createHmac("sha256", root)
    .update(JSON.stringify(["groovy.one/erased/v1", workspace, kind, value]))
    .digest("hex");
}

export async function importContacts(
  tx: Transaction,
  workspace: string,
  actor: string,
  key: WorkspaceCrypto,
  body: unknown,
  root: Buffer,
): Promise<Preview> {
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success)
    throw new CrmError(
      400,
      "INVALID_IMPORT",
      "Check source, region and mapped columns. Use 1–100 rows.",
    );
  const cmd = parsed.data;
  const { source, region, rows } = cmd.input;
  const batch = createHash("sha256")
    .update(JSON.stringify(cmd.input))
    .digest("hex");
  const people = rows.map((r) => normalize(r, region));
  const repository = crmRepository(tx, workspace, key);

  async function candidates(person: Person) {
    const alias = aliasIndex(key, source, person.external);

    const { rows: aliases } = await tx.query<Entry>(
      "SELECT * FROM crm.import_entry WHERE workspace_id=$1 AND alias_index=$2",
      [workspace, alias],
    );
    const identity = aliases[0];
    if (identity) openReceipt(key, identity);
    const points = await identityPoints(
      tx,
      workspace,
      key,
      root,
      person,
      identity,
    );
    if (!points) return null;
    const contacts = await pageContacts(
      tx,
      workspace,
      key,
      points.map((p) => p.id),
    );
    return contacts.map(({ id, name, email, phone, company, version }) => ({
      id,
      name,
      email,
      phone,
      company,
      version,
      allowed: !identity || identity.contact_id === id,
      matches: points
        .filter((p) => p.id === id)
        .map((p) => p.kind)
        .sort(),
    }));
  }

  async function preview() {
    const { rows: entries } = await tx.query<Entry>(
      "SELECT * FROM crm.import_entry WHERE workspace_id=$1 AND batch_index=$2",
      [workspace, key.exactIndex("import.batch", batch)],
    );
    const decisions = await tx.query<{ entry_id: string; kind: string }>(
      "SELECT entry_id,kind FROM crm.disposition WHERE workspace_id=$1 AND entry_id=ANY($2::uuid[])",
      [workspace, entries.map((e) => e.id)],
    );
    const seen = new Set<string>();
    const result: PreviewRow[] = [];
    for (const [index, { value, error }] of people.entries()) {
      const ordinal = index + 1;
      const entry = entries.find((e) => e.ordinal === ordinal);
      const base = {
        ordinal,
        candidates: [],
        addEmail: false,
        addPhone: false,
        separate: false,
      };
      if (entry) {
        const receipt = openReceipt(key, entry);
        const decision = decisions.rows.find((d) => d.entry_id === entry.id);
        result.push({
          ...base,
          state: decision?.kind === "compensated" ? "rejected" : entry.decision,
          reason: decision
            ? decision.kind === "review"
              ? "Queued for rollback review"
              : "Rolled back"
            : receipt.reason,
        });
        continue;
      }
      if (decisions.rows.length) {
        result.push({
          ...base,
          state: "invalid",
          reason: "Batch closed for rollback",
        });
        continue;
      }
      if (error) {
        result.push({ ...base, state: "invalid", reason: error });
        continue;
      }
      const ids = [
        value.external && "id:" + value.external,
        value.email && "email:" + value.email,
        value.phone && "phone:" + value.phone,
      ].filter(Boolean);
      if (ids.some((k) => seen.has(k))) {
        result.push({
          ...base,
          state: "waiting",
          reason: "Resolve the earlier matching row first",
        });
        continue;
      }
      ids.forEach((k) => seen.add(k));
      const options = await candidates(value);
      if (!options) {
        result.push({
          ...base,
          state: "invalid",
          reason: "Excluded by retention policy",
        });
        continue;
      }
      const has = (kind: string) =>
        options.some((c) => c.matches.includes(kind));
      result.push({
        ordinal,
        normalized: { email: value.email, phone: value.phone },
        state: options.length ? "review" : "new",
        reason: options.length ? "Check matching records" : "No match",
        candidates: options,
        addEmail: !!value.email && !has("email"),
        addPhone: !!value.phone && !has("phone"),
        separate: !has("source ID") && !has("email"),
      });
    }
    const stamp = key
      .exactIndex("import.preview", actor, batch, JSON.stringify(result))
      .toString("hex");
    return { rows: result, stamp };
  }

  const current = await preview();
  if (cmd.action === "preview") return current;
  const pending = current.rows.filter(
    (row) =>
      cmd.choices[row.ordinal - 1] &&
      ["new", "invalid", "review"].includes(row.state),
  );
  if (!pending.length) return current;
  if (current.stamp !== cmd.stamp)
    throw new CrmError(
      409,
      "STALE_IMPORT",
      "A matching record changed. Preview the file again.",
    );
  const touched = new Set<string>();
  for (const row of pending) {
    const choice = cmd.choices[row.ordinal - 1];
    const person = people[row.ordinal - 1].value;
    const candidate = row.candidates.find((c) => c.id === choice && c.allowed);
    let decision: Decision;
    let contact: { id: string; version: number } | undefined;
    let reason: string;
    if (choice === "reject") {
      decision = "rejected";
      reason = row.state === "invalid" ? row.reason : "Skipped by reviewer";
    } else if (choice === "new" && row.separate) {
      const { name, email, phone, company } = person;
      contact = await repository.save({ name, email, phone, company, source });
      decision = "created";
      reason = "Created a separate contact";
    } else if (candidate && !touched.has(candidate.id)) {
      touched.add(candidate.id);
      // Keep the existing identity, opportunity and graph. Fill blank slots,
      // then seal any unclaimed additional points against the survivor.
      const { id, version, company, email, phone } = candidate;
      contact = await repository.save({
        id,
        version,
        company: company || person.company,
        email: !email && row.addEmail ? person.email : email,
        phone: !phone && row.addPhone ? person.phone : phone,
      });
      for (const kind of ["email", "phone"] as const) {
        if (candidate[kind] && (kind === "email" ? row.addEmail : row.addPhone))
          await recordRequest(tx, workspace, actor, "admin", key, {
            action: "add",
            contactId: id,
            item: { kind, value: person[kind] },
          });
      }
      decision = "linked";
      reason = "Kept existing contact and references";
    } else
      throw new CrmError(
        409,
        "IMPORT_CONFLICT",
        "Resolve one row per survivor and use only the displayed options.",
      );
    const entry = {
      id: randomUUID(),
      actor_id: actor,
      ordinal: row.ordinal,
      decision,
      contact_id: contact?.id ?? null,
      contact_version: contact?.version ?? null,
    };
    const claim =
      contact && !row.candidates.some((c) => c.matches.includes("source ID"))
        ? person.external
        : "";
    const receipt = sealReceipt(key, entry, {
      batch,
      source,
      external: claim,
      reason,
    });
    await tx.query(
      `INSERT INTO crm.import_entry(workspace_id,id,actor_id,ordinal,decision,contact_id,contact_version,batch_index,alias_index,receipt_enc)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        workspace,
        entry.id,
        actor,
        row.ordinal,
        decision,
        entry.contact_id,
        entry.contact_version,
        ...receipt,
      ],
    );
  }
  return preview();
}

// Imports and public inquiries must respect the same aliases and deletion markers.
export async function identityPoints(
  tx: Transaction,
  workspace: string,
  key: WorkspaceCrypto,
  root: Buffer,
  person: { email: string; phone: string },
  identity?: Entry,
) {
  const email = key.emailIndex(person.email);
  const phone = phoneIndex(key, person.phone);
  const { rows: points } = await tx.query<{ id: string; kind: string }>(
    `SELECT id,'email' AS kind FROM crm.contact WHERE workspace_id=$1 AND email_index=$2
  UNION SELECT id,'phone' FROM crm.contact WHERE workspace_id=$1 AND phone_index=$3
  UNION SELECT contact_id,kind FROM crm.record_item WHERE workspace_id=$1 AND
   ((kind='email' AND value_index=$2) OR (kind='phone' AND value_index=$3))`,
    [workspace, email, phone],
  );
  if (identity) points.push({ id: identity.contact_id!, kind: "source ID" });
  const markers = [
    marker(root, workspace, "email", person.email),
    marker(root, workspace, "phone", person.phone),
  ].filter(Boolean);
  const blocked = await tx.query(
    `SELECT 1 FROM crm.disposition WHERE workspace_id=$1 AND
      ((kind='erased' AND markers && $2::text[]) OR (kind IN ('compensated','erased') AND contact_id=ANY($3::uuid[])))
       UNION ALL SELECT 1 FROM crm.preference_event WHERE workspace_id=$1 AND kind='erasure' AND (contact_id=ANY($3::uuid[]) OR exclusions && $2::text[]) LIMIT 1`,
    [workspace, markers, points.map((p) => p.id)],
  );
  if (blocked.rows.length) return null;
  return points;
}
