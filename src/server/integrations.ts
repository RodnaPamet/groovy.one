import { randomUUID } from "node:crypto";
import type { Transaction } from "@electric-sql/pglite";
import { z } from "zod";
import type { WorkspaceCrypto } from "./protection";
import { CrmError } from "./validation";

// Only synthetic bindings. No URL, outbound capability or vendor token is accepted.
const demoRef = z.string().regex(/^demo-[a-zA-Z0-9_-]{5,64}$/);
const credentials = z.strictObject({
  keyId: demoRef,
  secret: z.string().regex(/^demo-[a-zA-Z0-9_-]{16,128}$/),
});
const registry = {
  higgsfield: { name: "Higgsfield", config: z.strictObject({ account: demoRef }) },
  scenario: { name: "Scenario", config: z.strictObject({ project: demoRef }) },
} as const;
const provider = z.enum(["higgsfield", "scenario"]);
const revision = z.number().int().nonnegative();
const commands = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("connect"), provider, revision, config: z.unknown(), credentials }),
  z.strictObject({ action: z.literal("rotate"), provider, revision, credentials }),
  z.strictObject({ action: z.enum(["probe", "pause", "resume", "disconnect"]), provider, revision }),
]);

type Command = z.infer<typeof commands>;
type Provider = Command["provider"];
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
  capabilities: readonly ["local_probe"];
};

async function snapshot(tx: Transaction, workspaceId: string): Promise<Integration[]> {
  // List queries never retrieve ciphertext. Limit each provider's visible history independently.
  const { rows } = await tx.query<Snapshot & { history: Receipt[] }>(
    `
    SELECT provider, revision, state, health, tested_at, owner_id, target_hint,
      (SELECT json_agg(recent ORDER BY recent.revision DESC) FROM (
        SELECT action, health, revision, actor_id AS "actorId", occurred_at AS "occurredAt"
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
      name: registry[id].name,
      mode: "simulation",
      capabilities: ["local_probe"],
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

// A local integrity check only. Never log parse or decryption errors.
function probe(row: Locked, crypto: WorkspaceCrypto): Health {
  try {
    const open = (field: string, value: Uint8Array) =>
      JSON.parse(crypto.open(row.binding_id, `integration.${row.provider}.${field}`, value));
    registry[row.provider].config.parse(open("config", row.config_enc));
    credentials.parse(open("credentials." + row.credential_revision, row.credentials_enc));
    return "verified";
  } catch {
    return "failed";
  }
}

function invalid(): never {
  throw new CrmError(400, "INVALID_INTEGRATION", "Use a supported provider, action and demo settings.");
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
    throw new CrmError(409, "VERSION_CONFLICT", "Connection changed. Refresh and try again.");
  }
  const next = row.revision + 1;
  const seal = (binding: string, field: string, value: unknown) =>
    crypto.seal(binding, `integration.${cmd.provider}.${field}`, JSON.stringify(value));
  const disconnected = row.state === "disconnected";
  if (
    (cmd.action === "connect") !== disconnected ||
    (cmd.action === "resume" && row.state !== "paused") ||
    ((cmd.action === "probe" || cmd.action === "pause") && row.state !== "ready")
  ) {
    throw new CrmError(
      409,
      "CONNECTION_STATE",
      "This action is unavailable in the current connection state.",
    );
  }

  let health = row.health;
  switch (cmd.action) {
    case "connect": {
      const parsed = registry[cmd.provider].config.safeParse(cmd.config);
      if (!parsed.success) invalid();
      const ref = "account" in parsed.data ? parsed.data.account : parsed.data.project;
      const binding = randomUUID();
      await tx.query(
        `UPDATE crm.integration SET revision=$3, state='ready', owner_id=$4,
        binding_id=$5, target_hint=$6, config_enc=$7, credentials_enc=$8, credential_revision=$3
        WHERE workspace_id=$1 AND provider=$2`,
        [
          ...keys,
          next,
          actorId,
          binding,
          ref.slice(-4),
          seal(binding, "config", parsed.data),
          seal(binding, "credentials." + next, cmd.credentials),
        ],
      );
      break;
    }
    case "rotate":
      health = "unchecked";
      await tx.query(
        `UPDATE crm.integration SET revision=$3, credential_revision=$3,
        credentials_enc=$4, health='unchecked', tested_at=NULL WHERE workspace_id=$1 AND provider=$2`,
        [...keys, next, seal(row.binding_id, "credentials." + next, cmd.credentials)],
      );
      break;
    case "probe":
      if (row.tested_at && Date.now() - row.tested_at.getTime() < 3000) {
        throw new CrmError(429, "PROBE_THROTTLED", "Wait three seconds between checks.");
      }
      health = probe(row, crypto);
      await tx.query(
        `UPDATE crm.integration SET revision=$3, health=$4, tested_at=now()
        WHERE workspace_id=$1 AND provider=$2`,
        [...keys, next, health],
      );
      break;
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

export async function integrations(
  tx: Transaction,
  crypto: WorkspaceCrypto,
  workspaceId: string,
  actorId: string,
  body?: unknown,
): Promise<Integration[]> {
  const { rows } = await tx.query<{ allowed: boolean }>(
    `
    SELECT current_setting('app.tenant_id', true) = $1
      AND current_setting('app.actor_id', true) = $2
      AND crm.has_access($1, 'admin') AS allowed`,
    [workspaceId, actorId],
  );
  if (!rows[0].allowed) {
    throw new CrmError(403, "ACCESS_DENIED", "Workspace administrator access is required.");
  }
  if (body !== undefined) {
    const parsed = commands.safeParse(body);
    if (!parsed.success) invalid();
    await change(tx, crypto, workspaceId, actorId, parsed.data);
  }
  return snapshot(tx, workspaceId);
}
