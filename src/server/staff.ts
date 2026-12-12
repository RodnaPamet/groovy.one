import { randomUUID } from "node:crypto";
import type { Transaction } from "./types";
import { z } from "zod";
import { digest, newToken } from "./credentials";
import type { WorkspaceCrypto } from "./protection";
import type { Assignment, StaffMember, StaffRoster } from "./types";
import { CrmError } from "./validation";

const agencyId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const assignments = z
  .array(
    z.strictObject({
      workspaceId: agencyId,
      role: z.enum(["viewer", "editor"]),
    }),
  )
  .min(1);
const target = { agencyId, id: z.uuid(), revision: z.int().positive() };
const commands = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list"), agencyId }),
  z.strictObject({
    action: z.literal("add"),
    agencyId,
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    assignments,
  }),
  z.strictObject({ action: z.literal("save"), ...target, assignments }),
  z.strictObject({ action: z.literal("revoke"), ...target }),
]);

type Entry = Pick<StaffMember, "id" | "revision" | "status"> & {
  email_enc: Uint8Array;
  user_id: string | null;
};

async function roster(
  tx: Transaction,
  crypto: WorkspaceCrypto,
  agency: string,
  clients: StaffRoster["clients"],
): Promise<StaffRoster> {
  const { rows } = await tx.query<Entry>(
    `
 SELECT id,revision,email_enc,user_id,
   CASE WHEN revoked THEN 'revoked' WHEN user_id IS NOT NULL THEN 'active'
     WHEN expires_at>now() THEN 'pending' ELSE 'expired' END AS status
 FROM iam.staff WHERE agency_id=$1 ORDER BY revoked,created_at,id`,
    [agency],
  );
  const { rows: links } = await tx.query<
    { id: string } & (
      | (Assignment & { direct: false })
      | (StaffMember["direct"][number] & { direct: true })
    )
  >(
    `
 SELECT staff_id AS id, workspace_id AS "workspaceId",role,false AS direct FROM iam.assignment WHERE agency_id=$1
 UNION ALL
 SELECT f.id,m.workspace_id,m.role,true FROM iam.staff f JOIN iam.membership m ON m.user_id=f.user_id
   JOIN iam.client c ON c.workspace_id=m.workspace_id AND c.agency_id=f.agency_id
 WHERE f.agency_id=$1 AND NOT m.revoked`,
    [agency],
  );
  const staff = new Map<string, StaffMember>();
  for (const row of rows)
    staff.set(row.id, {
      id: row.id,
      email: crypto.open(row.id, "staff.email", row.email_enc),
      revision: row.revision,
      status: row.status,
      assignments: [],
      direct: [],
    });
  for (const { id, direct, role, workspaceId } of links) {
    const member = staff.get(id)!;
    if (direct) member.direct.push({ workspaceId, role });
    else if (member.status !== "revoked")
      member.assignments.push({ workspaceId, role });
  }
  return { clients, staff: [...staff.values()] };
}

export async function staffRequest(
  tx: Transaction,
  crypto: WorkspaceCrypto,
  actor: string,
  requestId: string,
  body: unknown,
): Promise<StaffRoster> {
  const parsed = commands.safeParse(body);
  if (!parsed.success)
    throw new CrmError(
      400,
      "INVALID_INPUT",
      "Check the staff details and client roles.",
    );
  const input = parsed.data;
  const agency = input.agencyId;
  const {
    rows: [scope],
  } = await tx.query<{ allowed: boolean }>(
    "SELECT iam.owns_agency($1) AS allowed, set_config('app.request_id',$2,true)",
    [agency, requestId],
  );
  if (!scope.allowed)
    throw new CrmError(
      403,
      "ACCESS_DENIED",
      "Staff assignments require an enabled agency and its owner.",
    );
  const { rows: clients } = await tx.query<{ id: string; name: string }>(
    "SELECT workspace_id AS id,name FROM iam.client WHERE agency_id=$1 ORDER BY position,workspace_id",
    [agency],
  );
  if (input.action === "list") return roster(tx, crypto, agency, clients);

  const roles = new Map<string, Assignment["role"]>();
  if (input.action !== "revoke") {
    const allowed = new Set(clients.map((c) => c.id));
    for (const grant of input.assignments) {
      if (!allowed.has(grant.workspaceId) || roles.has(grant.workspaceId))
        throw new CrmError(
          400,
          "INVALID_INPUT",
          "Choose each client once from this agency.",
        );
      roles.set(grant.workspaceId, grant.role);
    }
  }
  const adding = input.action === "add";
  const revoke = input.action === "revoke";
  const {
    rows: [prior],
  } = await tx.query<{
    id: string;
    email_index: Uint8Array;
    user_id: string | null;
    revision: number;
    revoked: boolean;
  }>(
    "SELECT id,email_index,user_id,revision,revoked FROM iam.staff WHERE agency_id=$1 AND " +
      (adding ? "email_index" : "id") +
      "=$2 FOR UPDATE",
    [agency, adding ? crypto.emailIndex(input.email) : input.id],
  );
  if (adding && prior)
    throw new CrmError(
      409,
      "ALREADY_STAFF",
      "This person is already listed. Edit their assignments instead.",
    );
  if (
    !adding &&
    (!prior || prior.revision !== input.revision || (revoke && prior.revoked))
  )
    throw new CrmError(
      409,
      "STALE_ASSIGNMENT",
      "Staff access changed. Reload the list and review it.",
    );
  const id = prior?.id ?? randomUUID();
  const revision = adding ? 1 : prior.revision + 1;
  let code: string | undefined;
  let user: string | null = null;
  if (!revoke) {
    const index = adding ? crypto.emailIndex(input.email) : prior.email_index;
    const {
      rows: [account],
    } = await tx.query<{ id: string; disabled: boolean; owner: boolean }>(
      `
     SELECT a.id,(a.disabled OR a.support) AS disabled,EXISTS(SELECT 1 FROM iam.agency_owner o WHERE o.user_id=a.id AND o.agency_id=$2) AS owner
     FROM iam.account a WHERE email_index=$1`,
      [index, agency],
    );
    if (
      account?.owner ||
      account?.disabled ||
      (prior?.user_id && prior.user_id !== account?.id)
    )
      throw new CrmError(
        409,
        "INELIGIBLE_ACCOUNT",
        "This account cannot be assigned.",
      );
    user = account?.id ?? null;
    if (!user) code = newToken();
  }
  const expiry =
    "CASE WHEN $4::text IS NOT NULL THEN now()+interval '24 hours' END";
  const params = [agency, id, user, code ? digest(code) : null, revision];
  if (adding) {
    await tx.query(
      `INSERT INTO iam.staff(agency_id,id,user_id,invite_hash,revision,expires_at,created_by,email_index,email_enc)
      VALUES ($1,$2,$3,$4,$5,${expiry},$6,$7,$8)`,
      [
        ...params,
        actor,
        crypto.emailIndex(input.email),
        crypto.seal(id, "staff.email", input.email),
      ],
    );
  } else {
    await tx.query(
      `UPDATE iam.staff SET user_id=coalesce(user_id,$3),invite_hash=$4,revision=$5,expires_at=${expiry},revoked=$6 WHERE agency_id=$1 AND id=$2`,
      [...params, revoke],
    );
  }
  // Record every affected workspace including removals. A stale revision
  // or any failed insert rolls the entire replacement back.
  const previous = await tx.query<{ workspace_id: string }>(
    "DELETE FROM iam.assignment WHERE agency_id=$1 AND staff_id=$2 RETURNING workspace_id",
    [agency, id],
  );
  const changed = new Set([
    ...previous.rows.map((x) => x.workspace_id),
    ...roles.keys(),
  ]);
  for (const client of changed) {
    const role = roles.get(client);
    if (role)
      await tx.query("INSERT INTO iam.assignment VALUES ($1,$2,$3,$4)", [
        agency,
        id,
        client,
        role,
      ]);
    await tx.query(
      `INSERT INTO iam.assignment_event(agency_id,staff_id,workspace_id,request_id,actor_id,revision,action,role)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        agency,
        id,
        client,
        requestId,
        actor,
        revision,
        input.action,
        role ?? null,
      ],
    );
  }
  const result = await roster(tx, crypto, agency, clients);
  if (code) result.code = code;
  return result;
}
