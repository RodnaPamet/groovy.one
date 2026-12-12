import type { Transaction } from "./types";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { digest, newToken } from "./credentials";
import type { WorkspaceCrypto } from "./protection";
import { CrmError } from "./validation";

const role = z.enum(["editor", "viewer"]);
const id = z.guid();
const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("invite"),
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    role,
  }),
  z.strictObject({ action: z.literal("role"), id, role }),
  z.strictObject({ action: z.literal("revoke"), id }),
  z.strictObject({ action: z.literal("restore"), id }),
]);

type Member = {
  id: string;
  email: string;
  role: "admin" | z.infer<typeof role>;
  status: "active" | "revoked" | "pending" | "expired";
};
type Membership = Omit<Member, "email"> & { email_enc: Uint8Array; user_id: string | null };

const selectMembership = `
  SELECT id, user_id, email_enc, role,
    CASE WHEN revoked THEN 'revoked'
         WHEN user_id IS NOT NULL THEN 'active'
         WHEN expires_at > now() THEN 'pending'
         ELSE 'expired' END AS status
    FROM iam.membership WHERE workspace_id = $1`;

// The transaction is already authorized for admin access to this client.
// Keep identity lookup separate from workspace grants. An existing account
// receives a grant without generating a code that could reset its password.
export async function team(
  tx: Transaction,
  crypto: WorkspaceCrypto,
  workspaceId: string,
  actorId: string,
  body?: unknown,
): Promise<{ members: Member[]; code?: string }> {
  const emailOf = (row: Membership) => crypto.open(row.id, "membership.email", row.email_enc);
  let code: string | undefined;
  if (body !== undefined) {
    const parsed = command.safeParse(body);
    if (!parsed.success) throw new CrmError(400, "INVALID_INPUT", "Check the team action, email and role.");
    const change = parsed.data;
    const [predicate, key] =
      change.action === "invite" ? ["email_index", crypto.emailIndex(change.email)] : ["id", change.id];
    const [grant] = (
      await tx.query<Membership>(selectMembership + " AND " + predicate + " = $2 FOR UPDATE", [
        workspaceId,
        key,
      ])
    ).rows;
    if (!grant && change.action !== "invite") {
      throw new CrmError(404, "MEMBER_NOT_FOUND", "Member not found.");
    }
    if (grant?.role === "admin") {
      throw new CrmError(403, "ADMIN_FIXED", "The owner’s access cannot be changed.");
    }
    if (change.action === "revoke") {
      await tx.query(
        "UPDATE iam.membership SET revoked = true, invite_hash = NULL, expires_at = NULL WHERE workspace_id = $1 AND id = $2",
        [workspaceId, grant.id],
      );
    } else if (change.action === "role") {
      if (grant.status !== "active") {
        throw new CrmError(409, "MEMBER_INACTIVE", "Only active members can change roles.");
      }
      await tx.query("UPDATE iam.membership SET role = $3 WHERE workspace_id = $1 AND id = $2", [
        workspaceId,
        grant.id,
        change.role,
      ]);
    } else {
      if (change.action === "restore" && grant.status !== "revoked") {
        throw new CrmError(409, "NOT_REVOKED", "Only revoked access can be restored.");
      }
      if (change.action === "invite" && grant && !["pending", "expired"].includes(grant.status)) {
        throw new CrmError(409, "ALREADY_MEMBER", "Manage this person’s existing access instead.");
      }
      const email = change.action === "invite" ? change.email : emailOf(grant);
      const nextRole = change.action === "invite" ? change.role : grant.role;
      const index = crypto.emailIndex(email);
      const [account] = (
        await tx.query<{ id: string; disabled: boolean }>(
          "SELECT id, (disabled OR support) AS disabled FROM iam.account WHERE email_index = $1",
          [index],
        )
      ).rows;
      // A restore must never transfer a linked grant to a different account,
      // even when the original email address has changed hands.
      if (grant?.user_id && grant.user_id !== account?.id) {
        throw new CrmError(409, "IDENTITY_CHANGED", "The original member no longer matches this email.");
      }
      if (account?.disabled) {
        throw new CrmError(409, "ACCOUNT_DISABLED", "This account cannot receive access.");
      }
      if (!account) code = newToken();
      const memberId = grant?.id ?? randomUUID();
      const params = [workspaceId, memberId, account?.id ?? null, nextRole, code ? digest(code) : null];
      const expiry = "CASE WHEN $5::text IS NOT NULL THEN now() + interval '24 hours' END";
      if (grant) {
        await tx.query(
          `UPDATE iam.membership
             SET user_id = $3, role = $4, revoked = false, invite_hash = $5, expires_at = ${expiry}
           WHERE workspace_id = $1 AND id = $2`,
          params,
        );
      } else {
        await tx.query(
          `INSERT INTO iam.membership
          (workspace_id, id, user_id, role, invite_hash, expires_at, created_by, email_index, email_enc)
          VALUES ($1, $2, $3, $4, $5, ${expiry}, $6, $7, $8)`,
          [...params, actorId, index, crypto.seal(memberId, "membership.email", email)],
        );
      }
    }
  }
  const { rows } = await tx.query<Membership>(selectMembership + " ORDER BY role <> 'admin', id", [
    workspaceId,
  ]);
  const members = rows.map((row) => ({
    id: row.id,
    role: row.role,
    status: row.status,
    email: emailOf(row),
  }));
  return code ? { members, code } : { members };
}
