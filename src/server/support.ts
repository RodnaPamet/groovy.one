import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Transaction, Session, SupportGrant } from "./types";
import { loadWorkspaceKey } from "./workspace-keys";
import { workspaceCrypto } from "./protection";
import { crmRepository } from "./crm";
import { CrmError } from "./validation";

const workspace = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const id = z.uuid();
const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list"), workspace }),
  z.strictObject({
    action: z.literal("approve"),
    workspace,
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    reason: z
      .string()
      .trim()
      .min(1)
      .max(240)
      .regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u),
    minutes: z.int().min(1).max(120).default(30),
  }),
  z.strictObject({ action: z.literal("revoke"), workspace, id }),
  z.strictObject({ action: z.literal("inbox") }),
  z.strictObject({ action: z.literal("read"), id }),
]);

function deny(): never {
  throw new CrmError(
    403,
    "ACCESS_DENIED",
    "Support access is unavailable or has expired.",
  );
}
export async function supportRequest(
  tx: Transaction,
  key: Buffer,
  user: Session,
  requestId: string,
  body: unknown,
) {
  const input = command.safeParse(body);
  if (!input.success)
    throw new CrmError(
      400,
      "INVALID_INPUT",
      "Choose an operator, a reason and a duration of up to two hours.",
    );
  const c = input.data;
  const operator = c.action === "inbox" || c.action === "read";
  if (operator !== !!user.support) deny();
  const identity = workspaceCrypto(key, "groovy.identity.v1");
  const reasonKey = (client: string) =>
    loadWorkspaceKey(tx, key, client, "support");
  const record = async (workspaceId: string, grantId: string) => {
    await tx.exec("SET LOCAL ROLE access_user");
    await tx.query(
      `INSERT INTO iam.audit(request_id,actor_id,workspace_id,action,result,support_id) VALUES($1,$2,$3,$4,'ok',$5)`,
      [requestId, user.id, workspaceId, "support." + c.action, grantId],
    );
  };
  const list = async (client: string | null): Promise<SupportGrant[]> => {
    const { rows } = await tx.query<{
      id: string;
      workspace: string;
      name: string;
      agency: string;
      expires: Date;
      operator_id: string;
      email_enc: Uint8Array;
      reason_enc: Uint8Array;
    }>(
      `
   SELECT g.id,g.workspace_id AS workspace,c.name,agency.name AS agency,g.expires_at AS expires,g.operator_id,a.email_enc,g.reason_enc
   FROM iam.support_grant g JOIN iam.client c USING(workspace_id) JOIN iam.agency agency ON agency.id=c.agency_id JOIN iam.account a ON a.id=g.operator_id
   WHERE g.revoked_at IS NULL AND g.expires_at>clock_timestamp() AND ($1::text IS NULL OR g.workspace_id=$1)
    AND ($2::uuid IS NULL OR g.operator_id=$2) ORDER BY g.expires_at`,
      [client, operator ? user.id : null],
    );
    const grants: SupportGrant[] = [];
    for (const r of rows)
      grants.push({
        id: r.id,
        workspace: r.workspace,
        name: r.name,
        agency: r.agency,
        expires: r.expires.toISOString(),
        email: identity.open(r.operator_id, "account.email", r.email_enc),
        reason: (await reasonKey(r.workspace)).open(
          r.id,
          "support.reason",
          r.reason_enc,
        ),
      });
    return grants;
  };
  if (c.action === "inbox") return list(null);
  if (c.action === "read") {
    const grant = (await list(null)).find((g) => g.id === c.id);
    if (!grant) deny();
    await tx.query(
      `SELECT set_config('app.tenant_id',$1,true),set_config('app.request_id',$2,true),set_config('app.support_id',$3,true)`,
      [grant.workspace, requestId, grant.id],
    );
    await tx.exec("SET LOCAL ROLE support_viewer");
    const verify = async () => {
      const {
        rows: [check],
      } = await tx.query<{ allowed: boolean }>(
        "SELECT crm.support_allowed($1) AS allowed",
        [grant.workspace],
      );
      if (!check.allowed) deny();
    };
    await verify();
    const { contacts, stages } = await crmRepository(
      tx,
      grant.workspace,
      await loadWorkspaceKey(tx, key, grant.workspace, "records"),
    ).snapshot([]);
    await verify();
    await record(grant.workspace, grant.id);
    return { grant, contacts, stages };
  }
  // The owner needs a current administrative grant on this exact client.
  const client = user.workspaces.find((w) => w.id === c.workspace);
  if (
    !client ||
    client.role !== "admin" ||
    !user.agencies.some((a) => a.id === client.agencyId)
  )
    deny();
  await tx.query("SELECT set_config('app.tenant_id',$1,true)", [c.workspace]);
  const {
    rows: [owner],
  } = await tx.query<{ ok: boolean }>("SELECT iam.approver($1) AS ok", [
    c.workspace,
  ]);
  if (!owner.ok) deny();
  if (c.action === "approve") {
    const {
      rows: [who],
    } = await tx.query<{ id: string }>(
      "SELECT id FROM iam.account WHERE email_index=$1 AND support AND NOT disabled FOR UPDATE",
      [identity.emailIndex(c.email)],
    );
    if (!who)
      throw new CrmError(
        400,
        "INVALID_OPERATOR",
        "Use an enrolled support operator’s email.",
      );
    const existing = await tx.query(
      "SELECT id FROM iam.support_grant WHERE workspace_id=$1 AND operator_id=$2 AND revoked_at IS NULL AND expires_at>clock_timestamp()",
      [c.workspace, who.id],
    );
    if (existing.rows.length)
      throw new CrmError(
        409,
        "ALREADY_APPROVED",
        "Revoke the current approval before issuing a new one.",
      );
    const grant = randomUUID();
    await tx.query(
      `INSERT INTO iam.support_grant(id,workspace_id,approved_by,operator_id,reason_enc,expires_at)
   VALUES($1,$2,$3,$4,$5,now()+make_interval(mins=>$6))`,
      [
        grant,
        c.workspace,
        user.id,
        who.id,
        (await reasonKey(c.workspace)).seal(grant, "support.reason", c.reason),
        c.minutes,
      ],
    );
    await record(c.workspace, grant);
  }
  if (c.action === "revoke") {
    const result = await tx.query(
      "UPDATE iam.support_grant SET revoked_at=clock_timestamp() WHERE id=$1 AND workspace_id=$2 AND revoked_at IS NULL AND expires_at>clock_timestamp() RETURNING id",
      [c.id, c.workspace],
    );
    if (!result.rows.length) deny();
    await record(c.workspace, c.id);
  }
  return list(c.workspace);
}
