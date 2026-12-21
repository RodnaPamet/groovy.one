import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { definition, answers } from "../features/forms/schema";
import { encrypt, decrypt } from "./protection";
import { wrappingKey } from "./workspace-keys";
import { CrmError } from "./validation";
import type { Transaction } from "./types";

const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("read") }),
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
) {
  const parsed = command.safeParse(body);
  if (!parsed.success)
    throw new CrmError(
      400,
      "INVALID_FORM",
      "Check the title, consent and contact fields.",
    );
  const cmd = parsed.data;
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
  const parsed = answers(form).safeParse(body);
  if (!parsed.success)
    throw new CrmError(
      400,
      "INVALID_ANSWERS",
      "Check the required fields and consent.",
    );
  const receipt = randomUUID();
  const sealed = encrypt(
    key,
    context(row, receipt),
    Buffer.from(JSON.stringify(parsed.data)),
  );
  await tx.query(
    "INSERT INTO crm.form_receipt(workspace_id,id,form_id,payload_enc) VALUES($1,$2,$3,$4)",
    [row.workspace_id, receipt, row.id, sealed],
  );
  return { accepted: true };
}
