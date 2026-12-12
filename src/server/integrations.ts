import { randomUUID } from "node:crypto";
import type { Transaction } from "./types";
import { z } from "zod";
import type { WorkspaceCrypto } from "./protection";
import { CrmError } from "./validation";

import {
  boundedProbe,
  canRun,
  provider,
  resolveProvider,
  type Provider,
  type Capability,
  type Failure,
  type LocalTransport,
} from "./providers";

const revision = z.number().int().nonnegative();
const commands = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.enum(["connect", "reauthorize"]),
    provider,
    revision,
    config: z.unknown(),
    credentials: z.unknown().optional(),
  }),
  z.strictObject({
    action: z.literal("rotate"),
    provider,
    revision,
    credentials: z.unknown().optional(),
  }),
  z.strictObject({
    action: z.enum(["probe", "pause", "resume", "disconnect"]),
    provider,
    revision,
  }),
]);

type Command = z.infer<typeof commands>;

type Health = "unchecked" | "verified" | "failed";
type Snapshot = {
  provider: Provider;
  revision: number;
  state: "disconnected" | "ready" | "paused";
  health: Health;
  tested_at: Date | null;
  owner_id: string | null;
  target_hint: string | null;
};
type Locked = Snapshot & {
  binding_id: string;
  config_enc: Uint8Array;
  credentials_enc: Uint8Array;
  credential_revision: number;
};
type Receipt = {
  action: Command["action"];
  health: Health;
  revision: number;
  actorId: string;
  occurredAt: string;
  checkId: string | null;
  failure: Failure | null;
  elapsedMs: number | null;
};

export type Integration = {
  provider: Provider;
  name: string;
  revision: number;
  state: Snapshot["state"];
  health: Health;
  ownerId: string | null;
  target: string | null;
  testedAt: string | null;
  history: Receipt[];
  mode: "simulation";
  capabilities: readonly Capability[];
};

async function snapshot(
  tx: Transaction,
  workspaceId: string,
): Promise<Integration[]> {
  // List queries never retrieve ciphertext. Limit each provider's visible history independently.
  const { rows } = await tx.query<Snapshot & { history: Receipt[] }>(
    `
    SELECT provider, revision, state, health, tested_at, owner_id, target_hint,
      (SELECT json_agg(recent ORDER BY recent.revision DESC) FROM (
        SELECT action, health, revision, actor_id AS "actorId", occurred_at AS "occurredAt",
          probe_id AS "checkId",failure_code AS failure,elapsed_ms AS "elapsedMs"
        FROM crm.integration_event e
        WHERE e.workspace_id = i.workspace_id AND e.provider = i.provider
        ORDER BY revision DESC LIMIT 10
      ) recent) AS history
    FROM crm.integration i WHERE workspace_id = $1`,
    [workspaceId],
  );
  return provider.options.map((id) => {
    const row = rows.find((item) => item.provider === id);
    return {
      provider: id,
      name: resolveProvider(id).name,
      mode: "simulation",
      capabilities: resolveProvider(id).capabilities,
      revision: row?.revision ?? 0,
      state: row?.state ?? "disconnected",
      health: row?.health ?? "unchecked",
      ownerId: row?.owner_id ?? null,
      target: row?.target_hint ? "••••" + row.target_hint : null,
      testedAt: row?.tested_at?.toISOString() ?? null,
      history: row?.history ?? [],
    };
  });
}

function checkedCredentials(provider: Provider, supplied: unknown) {
  if (supplied === undefined) {
    const secret = "demo-" + randomUUID();
    return provider === "runway"
      ? { apiKey: secret }
      : { keyId: "demo-" + randomUUID(), secret };
  }
  const parsed = resolveProvider(provider).credentials.safeParse(supplied);
  if (!parsed.success) invalid();
  return parsed.data;
}

// Each strict provider schema has exactly one target reference.
function targetReference(config: Record<string, string>) {
  return Object.values(config)[0];
}

function readSettings(row: Locked, crypto: WorkspaceCrypto) {
  try {
    const open = (field: string, value: Uint8Array) =>
      JSON.parse(
        crypto.open(
          row.binding_id,
          `integration.${row.provider}.${field}`,
          value,
        ),
      );
    const config = resolveProvider(row.provider).config.parse(
      open("config", row.config_enc),
    );
    resolveProvider(row.provider).credentials.parse(
      open("credentials." + row.credential_revision, row.credentials_enc),
    );
    const target = targetReference(config);
    return { provider: row.provider, offline: target === "demo-offline-5030" };
  } catch {
    return null;
  }
}

function invalid(): never {
  throw new CrmError(
    400,
    "INVALID_INTEGRATION",
    "Use a supported provider, action and demo settings.",
  );
}

async function change(
  tx: Transaction,
  crypto: WorkspaceCrypto,
  workspaceId: string,
  actorId: string,
  cmd: Command,
) {
  const keys = [workspaceId, cmd.provider];
  await tx.query(
    `INSERT INTO crm.integration (workspace_id, provider) VALUES ($1,$2)
    ON CONFLICT DO NOTHING`,
    keys,
  );
  const {
    rows: [row],
  } = await tx.query<Locked>(
    `SELECT * FROM crm.integration
    WHERE workspace_id=$1 AND provider=$2 FOR UPDATE`,
    keys,
  );
  if (row.revision !== cmd.revision) {
    throw new CrmError(
      409,
      "VERSION_CONFLICT",
      "Connection changed. Refresh and try again.",
    );
  }
  const next = row.revision + 1;
  const seal = (binding: string, field: string, value: unknown) =>
    crypto.seal(
      binding,
      `integration.${cmd.provider}.${field}`,
      JSON.stringify(value),
    );
  const disconnected = row.state === "disconnected";
  if (
    (cmd.action === "connect") !== disconnected ||
    (cmd.action === "resume" && row.state !== "paused") ||
    ((cmd.action === "probe" || cmd.action === "pause") &&
      row.state !== "ready")
  ) {
    throw new CrmError(
      409,
      "CONNECTION_STATE",
      "This action is unavailable in the current connection state.",
    );
  }

  let health = row.health;
  switch (cmd.action) {
    case "connect":
    case "reauthorize": {
      health = "unchecked";
      const parsed = resolveProvider(cmd.provider).config.safeParse(cmd.config);
      if (!parsed.success) invalid();
      const ref = targetReference(parsed.data);
      const binding = randomUUID();
      await tx.query(
        `UPDATE crm.integration SET revision=$3, state=CASE WHEN state='paused' THEN 'paused' ELSE 'ready' END, owner_id=$4,
        health='unchecked', tested_at=NULL,
        binding_id=$5, target_hint=$6, config_enc=$7, credentials_enc=$8, credential_revision=$3
        WHERE workspace_id=$1 AND provider=$2`,
        [
          ...keys,
          next,
          actorId,
          binding,
          ref.slice(-4),
          seal(binding, "config", parsed.data),
          seal(
            binding,
            "credentials." + next,
            checkedCredentials(cmd.provider, cmd.credentials),
          ),
        ],
      );
      break;
    }
    case "rotate":
      health = "unchecked";
      await tx.query(
        `UPDATE crm.integration SET revision=$3, credential_revision=$3,
        credentials_enc=$4, health='unchecked', tested_at=NULL WHERE workspace_id=$1 AND provider=$2`,
        [
          ...keys,
          next,
          seal(
            row.binding_id,
            "credentials." + next,
            checkedCredentials(cmd.provider, cmd.credentials),
          ),
        ],
      );
      break;
    case "probe": {
      // The row lock serializes reservations across app instances. Rotating
      // credentials or replacing the binding cannot reset the rolling budget.
      const {
        rows: [budget],
      } = await tx.query<{
        busy: boolean;
        limited: boolean;
        cooldown: boolean;
      }>(
        `
        SELECT count(*)>=5 AS limited,
          count(*) FILTER(WHERE revision=$3 AND started_at>clock_timestamp()-interval '15 seconds')>0 AS busy,
          coalesce($4::timestamptz>clock_timestamp()-interval '3 seconds',false) AS cooldown
        FROM crm.integration_probe WHERE workspace_id=$1 AND provider=$2
          AND started_at>clock_timestamp()-interval '1 minute'`,
        [...keys, row.revision, row.tested_at],
      );
      if (budget.busy || budget.limited || budget.cooldown)
        throw new CrmError(
          429,
          "PROBE_THROTTLED",
          "A check is pending or the check limit was reached. Wait a minute and refresh.",
        );
      const id = randomUUID();
      await tx.query(
        `INSERT INTO crm.integration_probe(workspace_id,provider,id,actor_id,binding_id,revision)
        VALUES ($1,$2,$3,$4,$5,$6)`,
        [...keys, id, actorId, row.binding_id, row.revision],
      );
      return { id, provider: cmd.provider };
    }
    case "pause":
    case "resume":
      await tx.query(
        `UPDATE crm.integration SET revision=$3, state=$4
        WHERE workspace_id=$1 AND provider=$2`,
        [...keys, next, cmd.action === "pause" ? "paused" : "ready"],
      );
      break;
    case "disconnect":
      health = "unchecked";
      await tx.query(
        `UPDATE crm.integration SET revision=$3, state='disconnected', health='unchecked',
        owner_id=NULL, binding_id=NULL, target_hint=NULL, config_enc=NULL,
        credentials_enc=NULL, credential_revision=NULL, tested_at=NULL
        WHERE workspace_id=$1 AND provider=$2`,
        [...keys, next],
      );
  }

  await tx.query(
    `INSERT INTO crm.integration_event
    (workspace_id, provider, revision, actor_id, action, health) VALUES ($1,$2,$3,$4,$5,$6)`,
    [...keys, next, actorId, cmd.action, health],
  );
}

export type IntegrationScope = <T>(
  action: string,
  use: (tx: Transaction, actor: string, crypto: WorkspaceCrypto) => Promise<T>,
) => Promise<T>;
type Grant = { provider: Provider; id: string };

// Re-resolve the exact grant under a fresh login check before dispatch and
// again at settlement. A new binding or any revision invalidates earlier work.
async function active(
  tx: Transaction,
  workspace: string,
  actor: string,
  grant: Grant,
) {
  const {
    rows: [row],
  } = await tx.query<Locked>(
    `
    SELECT i.* FROM crm.integration i JOIN crm.integration_probe p
    USING(workspace_id,provider,revision,binding_id)
    WHERE i.workspace_id=$1 AND i.provider=$2 AND p.id=$3 AND p.actor_id=$4
      AND i.state='ready' AND p.started_at>clock_timestamp()-interval '15 seconds'
    FOR UPDATE OF i`,
    [workspace, grant.provider, grant.id, actor],
  );
  if (!row || !canRun(grant.provider, "local_probe"))
    throw new CrmError(
      409,
      "STALE_CHECK",
      "This check has expired or the connection changed. Refresh and try again.",
    );
  return row;
}

export async function integrations(
  scope: IntegrationScope,
  workspaceId: string,
  body?: unknown,
  transport?: LocalTransport,
): Promise<Integration[]> {
  const result = await scope(
    body === undefined ? "integrations.read" : "integrations.change",
    async (tx, actorId, crypto) => {
      const { rows } = await tx.query<{ allowed: boolean }>(
        `SELECT current_setting('app.tenant_id', true) = $1
        AND current_setting('app.actor_id', true) = $2
        AND crm.has_access($1, 'admin') AS allowed`,
        [workspaceId, actorId],
      );
      if (!rows[0].allowed)
        throw new CrmError(
          403,
          "ACCESS_DENIED",
          "Workspace administrator access is required.",
        );
      if (body !== undefined) {
        const parsed = commands.safeParse(body);
        if (!parsed.success) invalid();
        const grant = await change(
          tx,
          crypto,
          workspaceId,
          actorId,
          parsed.data,
        );
        if (grant) return grant;
      }
      return snapshot(tx, workspaceId);
    },
  );
  if (Array.isArray(result)) return result;

  const input = await scope(
    "integrations.dispatch",
    async (tx, actor, crypto) =>
      readSettings(await active(tx, workspaceId, actor, result), crypto),
  );
  const started = performance.now();
  // Never hold a database transaction during transport. Retry is manual.
  const failure = input
    ? await boundedProbe(input, transport)
    : "invalid_credentials";
  const elapsed = Math.round(performance.now() - started);
  return scope("integrations.complete", async (tx, actor) => {
    const row = await active(tx, workspaceId, actor, result);
    const health = failure ? "failed" : "verified";
    const keys = [workspaceId, result.provider, row.revision + 1, health];
    await tx.query(
      `UPDATE crm.integration SET revision=$3,health=$4,tested_at=clock_timestamp()
      WHERE workspace_id=$1 AND provider=$2`,
      keys,
    );
    await tx.query(
      `INSERT INTO crm.integration_event
      (workspace_id,provider,revision,health,actor_id,action,probe_id,failure_code,elapsed_ms)
      VALUES ($1,$2,$3,$4,$5,'probe',$6,$7,$8)`,
      [...keys, actor, result.id, failure, elapsed],
    );
    return snapshot(tx, workspaceId);
  });
}
