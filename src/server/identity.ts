import { randomUUID } from "node:crypto";
import { setupKind } from "./setup";
import { initializeOwner } from "./portfolio";
import type { Database, Transaction } from "./types";
import { z } from "zod";
import {
  checkPassword,
  digest,
  hashPassword,
  newSecret,
  newToken,
  verifyTotp,
} from "./credentials";
import type { WorkspaceCrypto } from "./protection";
import type { Agency, Session, Workspace } from "./types";
import { CrmError } from "./validation";

const code = z.string().min(1).max(128);
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const fields = { email, password: z.string(), otp: z.string().optional() };
const commands = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("prepare"), code }),
  z.strictObject({
    action: z.literal("register"),
    code,
    ...fields,
    sample: z.literal(true).optional(),
    agencyName: z.string().optional(),
    clientName: z.string().optional(),
  }),
  z.strictObject({ action: z.literal("login"), ...fields }),
  z.strictObject({ action: z.literal("logout") }),
]);
type Command = z.infer<typeof commands>;
type Auth = Extract<Command, { action: "login" | "register" }>;
type Account = {
  id: string;
  email_enc: Uint8Array;
  pass_hash: string;
  totp_enc: Uint8Array | null;
  last_step: number;
  support: boolean;
};

export async function principal(tx: Transaction, token: string) {
  const hash = digest(token);
  await tx.exec("SET LOCAL ROLE access_user");
  const {
    rows: [account],
  } = await tx.query<Pick<Account, "id" | "email_enc" | "support">>(
    "SELECT id,email_enc,support FROM iam.account a JOIN iam.session s ON a.id=s.user_id WHERE token_hash=$1 AND expires_at>now() AND NOT a.disabled",
    [hash],
  );
  if (!account)
    throw new CrmError(
      401,
      "UNAUTHENTICATED",
      "Sign in to open your workspace.",
    );
  await tx.query(
    "SELECT set_config('app.actor_id',$1,true),set_config('app.session_hash',$2,true)",
    [account.id, hash],
  );
  const { rows: workspaces } = await tx.query<Workspace>(
    `SELECT m.workspace_id AS id, c.name, m.role, a.name AS agency, c.agency_id AS "agencyId"
       FROM iam.effective_access m JOIN iam.client c USING(workspace_id)
       JOIN iam.agency a ON a.id=c.agency_id
      WHERE m.user_id=$1
      ORDER BY c.position,c.workspace_id`,
    [account.id],
  );
  const { rows: agencies } = await tx.query<Agency>(
    `SELECT a.id,a.name FROM iam.agency_owner o
       JOIN iam.agency a ON a.id=o.agency_id JOIN iam.account u ON u.id=o.user_id
       WHERE o.user_id=$1 AND u.totp_enc IS NOT NULL ORDER BY a.name,a.id`,
    [account.id],
  );
  return { ...account, workspaces, agencies };
}

export async function profile(
  tx: Transaction,
  crypto: WorkspaceCrypto,
  token: string,
): Promise<Session> {
  const { id, email_enc, workspaces, agencies, support } = await principal(
    tx,
    token,
  );
  return {
    id,
    email: crypto.open(id, "account.email", email_enc),
    ...(support && { support: true }),
    workspaces,
    agencies,
  };
}

function invalidCode(): never {
  throw new CrmError(
    400,
    "INVALID_CODE",
    "This code is invalid, expired or already used.",
  );
}

async function enrollment(
  tx: Transaction,
  crypto: WorkspaceCrypto,
  directory: string,
  token: string,
  prepare: boolean,
) {
  const hash = digest(token);
  const {
    rows: [invitation],
  } = await tx.query<{
    id: string;
    email_enc: Uint8Array;
    source: "direct" | "staff";
  }>(
    `WITH client_invite AS (SELECT id,email_enc,'direct' AS source FROM iam.membership WHERE invite_hash=$1 AND user_id IS NULL
      AND NOT revoked AND expires_at>now() FOR UPDATE),
     staff_invite AS (SELECT f.id,f.email_enc,'staff' FROM iam.staff f JOIN iam.agency g ON g.id=f.agency_id
       WHERE f.invite_hash=$1 AND f.user_id IS NULL AND NOT f.revoked AND g.staff_enabled AND f.expires_at>now() FOR UPDATE OF f)
     SELECT * FROM client_invite UNION ALL SELECT * FROM staff_invite`,
    [hash],
  );
  if (invitation)
    return {
      source: invitation.source,
      email: crypto.open(
        invitation.id,
        invitation.source === "staff" ? "staff.email" : "membership.email",
        invitation.email_enc,
      ),
      secret: null,
    };
  const kind = await setupKind(directory, hash);
  if (!kind) invalidCode();
  const {
    rows: [state],
  } = await tx.query<{ occupied: boolean; legacy: boolean; used: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM iam.account) AS occupied,
            EXISTS(SELECT 1 FROM iam.client WHERE agency_id='primary') AS legacy,
            EXISTS(SELECT 1 FROM iam.setup_receipt WHERE hash=$1) AS used`,
    [hash],
  );
  if (state.used || state.occupied !== (kind !== "initial")) invalidCode();
  const setup =
    kind === "initial" && state.legacy ? ("upgrade" as const) : kind;
  if (prepare) {
    await tx.query(
      "INSERT INTO iam.enrollment VALUES ($1,$2) ON CONFLICT DO NOTHING",
      [hash, crypto.seal(hash, "setup.totp", newSecret())],
    );
  }
  const {
    rows: [pending],
  } = await tx.query<{ secret_enc: Uint8Array }>(
    "SELECT secret_enc FROM iam.enrollment WHERE hash=$1 FOR UPDATE",
    [hash],
  );
  if (!pending) invalidCode();
  return {
    email: null,
    setup,
    secret: crypto.open(hash, "setup.totp", pending.secret_enc),
  };
}

async function authenticate(
  tx: Transaction,
  crypto: WorkspaceCrypto,
  directory: string,
  input: Auth,
) {
  const index = crypto.emailIndex(input.email);
  const {
    rows: [account],
  } = await tx.query<Account>(
    "SELECT * FROM iam.account WHERE email_index=$1 AND NOT disabled FOR UPDATE",
    [index],
  );
  if (input.action === "login") {
    if (!(await checkPassword(input.password, account?.pass_hash)))
      throw new CrmError(401, "INVALID_LOGIN", "Check the email and password.");
    if (account.totp_enc) {
      const secret = crypto.open(account.id, "account.totp", account.totp_enc);
      const step = verifyTotp(
        secret,
        input.otp ?? "",
        Number(account.last_step),
      );
      await tx.query(
        "UPDATE iam.account SET last_step=$2 WHERE id=$1 AND last_step<$2",
        [account.id, step],
      );
    }
    return { id: account.id };
  }
  const pending = await enrollment(tx, crypto, directory, input.code, false);
  if (account || (pending.email && pending.email !== input.email))
    invalidCode();
  if (
    (!pending.secret || pending.setup === "support") &&
    (input.sample ||
      input.agencyName !== undefined ||
      input.clientName !== undefined)
  )
    throw new CrmError(
      400,
      "INVALID_INPUT",
      "Client invitations cannot create an agency.",
    );
  const id = randomUUID();
  const secret = pending.secret;
  const step = secret ? verifyTotp(secret, input.otp ?? "", -1) : -1;
  await tx.query(
    `INSERT INTO iam.account(id,email_index,email_enc,pass_hash,totp_enc,last_step,support)
                  VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      id,
      index,
      crypto.seal(id, "account.email", input.email),
      await hashPassword(input.password),
      secret ? crypto.seal(id, "account.totp", secret) : null,
      step,
      pending.setup === "support",
    ],
  );
  if (secret) {
    const hash = digest(input.code);
    await tx.query(
      "INSERT INTO iam.setup_receipt(hash,user_id) VALUES ($1,$2)",
      [hash, id],
    );
    await tx.query("DELETE FROM iam.enrollment WHERE hash=$1", [hash]);
  } else {
    await tx.query(
      pending.source === "staff"
        ? "UPDATE iam.staff SET user_id=$1,invite_hash=NULL,expires_at=NULL,revision=revision+1 WHERE invite_hash=$2"
        : "UPDATE iam.membership SET user_id=$1,invite_hash=NULL,expires_at=NULL WHERE invite_hash=$2",
      [id, digest(input.code)],
    );
  }
  return { id, setup: pending.setup };
}

export async function audit(
  tx: Transaction,
  requestId: string,
  action: string,
  result: string,
  actor?: string,
  workspace?: string,
) {
  await tx.exec("SET LOCAL ROLE access_user");
  await tx.query(
    "INSERT INTO iam.audit(request_id,actor_id,workspace_id,action,result) VALUES ($1,$2,$3,$4,$5)",
    [requestId, actor, workspace, action, result],
  );
}

// Reserve attempts in a separate transaction so failed logins and rollbacks
// cannot reset their own counter. The database only stores keyed email digests.
async function throttle(db: Database, bucket: string) {
  const attempts = await db.transaction(async (tx) => {
    await tx.exec(
      "SET LOCAL ROLE access_user; DELETE FROM iam.throttle WHERE until_at<=now()",
    );
    const {
      rows: [result],
    } = await tx.query<{ attempts: number }>(
      `
      INSERT INTO iam.throttle VALUES ($1,1,now()+interval '15 minutes')
      ON CONFLICT(bucket) DO UPDATE SET attempts=iam.throttle.attempts+1 RETURNING attempts`,
      [bucket],
    );
    return result.attempts;
  });
  if (attempts > 8)
    throw new CrmError(
      429,
      "RATE_LIMITED",
      "Too many attempts. Try again in 15 minutes.",
    );
}

export async function sessionRequest(
  db: Database,
  key: Buffer,
  crypto: WorkspaceCrypto,
  directory: string,
  token: string,
  body?: unknown,
): Promise<{ data: unknown; token?: string }> {
  if (body === undefined)
    return db.transaction(async (tx) => ({
      data: await profile(tx, crypto, token),
    }));
  const parsed = commands.safeParse(body);
  if (!parsed.success)
    throw new CrmError(400, "INVALID_INPUT", "Check the account details.");
  const input = parsed.data;
  const requestId = randomUUID();
  const action = "account." + input.action;
  const bucket =
    "email" in input ? crypto.emailIndex(input.email)!.toString("hex") : "";
  try {
    if (bucket) await throttle(db, bucket);
    return await db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE access_user");
      if (input.action === "logout") {
        const {
          rows: [session],
        } = await tx.query<{ user_id: string }>(
          "DELETE FROM iam.session WHERE token_hash=$1 RETURNING user_id",
          [digest(token)],
        );
        await audit(tx, requestId, action, "ok", session?.user_id);
        return { data: {}, token: "" };
      }
      if (input.action === "prepare") {
        const pending = await enrollment(
          tx,
          crypto,
          directory,
          input.code,
          true,
        );
        return {
          data: pending.secret
            ? pending
            : { email: pending.email, secret: null },
        };
      }
      if (input.action === "register")
        await tx.query("SELECT pg_advisory_xact_lock(708341)");
      const { id, setup } = await authenticate(tx, crypto, directory, input);
      const next = newToken();
      await tx.query("DELETE FROM iam.throttle WHERE bucket=$1", [bucket]);
      await tx.query(
        "DELETE FROM iam.session WHERE token_hash=$1 OR expires_at<=now()",
        [digest(token)],
      );
      await tx.query(
        "INSERT INTO iam.session(token_hash,user_id) VALUES ($1,$2)",
        [digest(next), id],
      );
      if (setup && setup !== "support" && input.action === "register") {
        await principal(tx, next);
        await initializeOwner(
          tx,
          crypto,
          key,
          { id, email: input.email },
          setup,
          input,
        );
      }
      await audit(tx, requestId, action, "ok", id);
      return { data: await profile(tx, crypto, next), token: next };
    });
  } catch (error) {
    if (error instanceof CrmError)
      await db.transaction((tx) => audit(tx, requestId, action, error.code));
    throw error;
  }
}
