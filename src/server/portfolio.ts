import { randomUUID } from "node:crypto";
import type { Transaction } from "./types";
import { z } from "zod";
import { digest } from "./credentials";
import { crmRepository } from "./crm";
import { examples, stages, workspaces } from "./fixtures";
import { loadWorkspaceKey, provisionKeys } from "./workspace-keys";
import type { WorkspaceCrypto } from "./protection";
import type { Session } from "./types";
import { CrmError } from "./validation";

const name = z
  .string()
  .regex(/^[^\p{Cc}\p{Cs}\p{Zl}\p{Zp}]+$/u)
  .normalize()
  .trim()
  .overwrite((value) => value.replace(/\s+/g, " "))
  .min(1)
  .max(80);
const names = { agencyName: name, clientName: name };
const requestId = z.uuid().toLowerCase();
const commands = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("agency"), requestId, ...names }),
  z.strictObject({
    action: z.literal("client"),
    requestId,
    agencyId: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
    clientName: name,
  }),
]);
type Owner = Pick<Session, "id" | "email">;
type Setup = "initial" | "agency" | "upgrade";

function invalid(): never {
  throw new CrmError(
    400,
    "INVALID_INPUT",
    "Check the agency and client details.",
  );
}

function denied(): never {
  throw new CrmError(
    403,
    "ACCESS_DENIED",
    "You need agency owner access to do that.",
  );
}

function requireDistinct(rows: { name: string }[], value: string) {
  if (rows.some((row) => row.name.toLowerCase() === value.toLowerCase()))
    throw new CrmError(
      409,
      "DUPLICATE_NAME",
      "That name is already in use. Choose a different name.",
    );
}

async function assignOwner(tx: Transaction, user: string, agencyId: string) {
  await tx.query("INSERT INTO iam.agency_member VALUES ($1,$2)", [
    agencyId,
    user,
  ]);
  await tx.query("INSERT INTO iam.agency_owner VALUES ($1,$2)", [
    agencyId,
    user,
  ]);
}

async function createAgency(tx: Transaction, user: string, name: string) {
  const agencyId = randomUUID();
  await tx.query("INSERT INTO iam.agency(id,name) VALUES ($1,$2)", [
    agencyId,
    name,
  ]);
  await assignOwner(tx, user, agencyId);
  return agencyId;
}

async function grantAdmin(
  tx: Transaction,
  crypto: WorkspaceCrypto,
  user: Owner,
  id: string,
) {
  const grant = randomUUID();
  await tx.query(
    `INSERT INTO iam.membership(id,workspace_id,user_id,email_enc,email_index,role,created_by)
     VALUES ($1,$2,$3,$4,$5,'admin',$3)`,
    [
      grant,
      id,
      user.id,
      crypto.seal(grant, "membership.email", user.email),
      crypto.emailIndex(user.email),
    ],
  );
}

async function createClient(
  tx: Transaction,
  crypto: WorkspaceCrypto,
  key: Buffer,
  user: Owner,
  agencyId: string,
  clientName: string,
  id: string = randomUUID(),
) {
  await tx.query(
    "SELECT set_config('app.tenant_id',$1,true),set_config('app.agency_id',$2,true)",
    [id, agencyId],
  );
  await tx.exec("SET LOCAL ROLE provision_user");
  await tx.query("INSERT INTO crm.workspace VALUES ($1,$2)", [id, clientName]);
  await provisionKeys(tx, key, id);
  await tx.query("INSERT INTO crm.pipeline VALUES ($1,'sales','Sales')", [id]);
  for (const [position, stage] of stages.entries()) {
    await tx.query(
      "INSERT INTO crm.stage(workspace_id,id,name,position,status) VALUES ($1,$2,$3,$4,CASE WHEN $2 IN ('won','lost') THEN $2 ELSE 'open' END)",
      [id, stage.id, stage.name, position],
    );
  }
  await tx.exec("SET LOCAL ROLE access_user");
  await tx.query(
    `INSERT INTO iam.client(workspace_id,agency_id,name,position)
     SELECT $1,$2,$3,coalesce(max(position)+1,0) FROM iam.client`,
    [id, agencyId, clientName],
  );
  await grantAdmin(tx, crypto, user, id);
  return id;
}

// This runs inside registration, after the new MFA session exists. Even
// demonstration contacts go through the ordinary workspace policies.
export async function initializeOwner(
  tx: Transaction,
  crypto: WorkspaceCrypto,
  key: Buffer,
  user: Owner,
  setup: Setup,
  input: { agencyName?: string; clientName?: string; sample?: true },
) {
  if (setup === "upgrade") {
    if (
      input.sample ||
      input.agencyName !== undefined ||
      input.clientName !== undefined
    )
      invalid();
    await assignOwner(tx, user.id, "primary");
    const { rows } = await tx.query<{ workspace_id: string }>(
      "SELECT workspace_id FROM iam.client WHERE agency_id='primary'",
    );
    for (const row of rows)
      await grantAdmin(tx, crypto, user, row.workspace_id);
    return;
  }
  if (input.sample) {
    if (
      setup !== "initial" ||
      input.agencyName !== undefined ||
      input.clientName !== undefined
    )
      invalid();
    await assignOwner(tx, user.id, "primary");
    for (const { id, name } of workspaces) {
      await createClient(tx, crypto, key, user, "primary", name, id);
      await tx.exec("SET LOCAL ROLE app_user");
      const repository = crmRepository(
        tx,
        id,
        await loadWorkspaceKey(tx, key, id, "records"),
      );
      const now = Date.now();
      for (const [i, contact] of examples(id).entries()) {
        await repository.save(contact, new Date(now - (i * 34 + 1) * 3600000));
      }
      await tx.exec("SET LOCAL ROLE access_user");
    }
    return;
  }
  const result = z.object(names).safeParse(input);
  if (!result.success) invalid();
  const { agencyName, clientName } = result.data;
  let agencyId = "primary";
  if (setup === "initial") {
    await tx.query("UPDATE iam.agency SET name=$1 WHERE id='primary'", [
      agencyName,
    ]);
    await assignOwner(tx, user.id, agencyId);
  } else {
    agencyId = await createAgency(tx, user.id, agencyName);
  }
  await createClient(tx, crypto, key, user, agencyId, clientName);
}

export async function provision(
  tx: Transaction,
  crypto: WorkspaceCrypto,
  key: Buffer,
  user: Session,
  body: unknown,
) {
  const parsed = commands.safeParse(body);
  if (!parsed.success) invalid();
  const input = parsed.data;
  const owns = (id: string) => user.agencies.some((a) => a.id === id);
  if (
    !user.agencies.length ||
    (input.action === "client" && !owns(input.agencyId))
  )
    denied();

  // Reauthorize retries before returning any prior result. The receipt and
  // every new grant commit together. Serialize concurrent creates by owner.
  await tx.query("SELECT id FROM iam.account WHERE id=$1 FOR UPDATE", [
    user.id,
  ]);
  const fingerprint = digest(JSON.stringify(input));
  const {
    rows: [prior],
  } = await tx.query<{
    agency_id: string;
    workspace_id: string;
    fingerprint: string;
  }>(
    "SELECT agency_id,workspace_id,fingerprint FROM iam.portfolio_request WHERE actor_id=$1 AND request_id=$2",
    [user.id, input.requestId],
  );
  if (prior) {
    if (!owns(prior.agency_id)) denied();
    if (prior.fingerprint !== fingerprint)
      throw new CrmError(
        409,
        "IDEMPOTENCY_CONFLICT",
        "This request was already used for different details.",
      );
    return {
      agencyId: prior.agency_id,
      workspaceId: prior.workspace_id,
      replay: true,
    };
  }
  let agencyId: string;
  if (input.action === "agency") {
    requireDistinct(user.agencies, input.agencyName);
    agencyId = await createAgency(tx, user.id, input.agencyName);
  } else {
    agencyId = input.agencyId;
    const { rows } = await tx.query<{ name: string }>(
      "SELECT name FROM iam.client WHERE agency_id=$1",
      [agencyId],
    );
    requireDistinct(rows, input.clientName);
  }
  const workspaceId = await createClient(
    tx,
    crypto,
    key,
    user,
    agencyId,
    input.clientName,
  );
  await tx.query(
    "INSERT INTO iam.portfolio_request(actor_id,request_id,fingerprint,agency_id,workspace_id) VALUES ($1,$2,$3,$4,$5)",
    [user.id, input.requestId, fingerprint, agencyId, workspaceId],
  );
  return { agencyId, workspaceId, replay: false };
}
