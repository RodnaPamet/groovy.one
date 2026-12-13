import {
  openPreference,
  type PreferenceRow,
} from "../../src/server/preference-values";
import { openReceipt, type Entry } from "../../src/server/import-receipt";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { digest } from "../../src/server/credentials";
import { rotateWorkspace } from "../../src/server/key-migration";
import { verifyKey } from "../../src/server/key-binding";
import { loadWorkspaceKey } from "../../src/server/workspace-keys";
import { postgres } from "../../src/server/postgres";
import { inWorkspace, openStore, type CrmStore } from "../../src/server/store";
import { crmRepository } from "../../src/server/crm";
import type { Database, Transaction } from "../../src/server/types";
import type { Integration } from "../../src/server/integrations";
import { verifyInventory } from "./policy-inventory";

type Fixture = {
  root: Database;
  key: Buffer;
  dir: string;
  url: string;
  appUrl: string;
  identityUrl: string;
  workerUrl: string;
  token: string;
  rep: string;
};

const run = promisify(execFile);
const workspace = "studio";
const email = "rotation-canary@example.test";
const task = "synthetic-task-" + randomUUID();

async function waitForReaders(tx: Transaction) {
  for (let i = 0; i < 300; i++) {
    await tx.exec("SELECT pg_stat_clear_snapshot()");
    const { rows } = await tx.query<{ usename: string }>(`
      SELECT usename FROM pg_stat_activity
      WHERE pg_backend_pid()=ANY(pg_blocking_pids(pid)) ORDER BY usename`);
    if (rows.length === 3) {
      assert.deepEqual(
        rows.map((row) => row.usename),
        ["groovy_app", "groovy_app", "groovy_worker"],
      );
      return;
    }
    await delay(50);
  }
  assert.fail("Two app processes and a worker must wait behind the rotation");
}

async function generation(db: Transaction) {
  const { rows } = await db.query<{ generation: number }>(`
    SELECT generation FROM crm.workspace_key
    WHERE workspace_id='studio' AND status='active' ORDER BY purpose`);
  return rows.map((row) => row.generation);
}

async function verifyCurrent(db: Transaction, key: Buffer) {
  assert.deepEqual(await generation(db), [2, 2, 2]);
  const records = await loadWorkspaceKey(db, key, workspace, "records");
  const { rows: receipts } = await db.query<Entry>(
    "SELECT * FROM crm.import_entry WHERE workspace_id=$1",
    [workspace],
  );
  assert.equal(receipts.length, 1);
  assert.equal(openReceipt(records, receipts[0]).external, "replay");
  const { rows: events } = await db.query<PreferenceRow>(
    "SELECT * FROM crm.preference_event WHERE workspace_id=$1",
    [workspace],
  );
  assert.equal(events.length, 1);
  assert.equal(openPreference(records, events[0]).evidence, "review-1");
  const person = await crmRepository(db, workspace, records).findByEmail(
    email.toUpperCase(),
  );
  assert.equal(person?.name, "Rotation canary");
  const integration = await loadWorkspaceKey(db, key, workspace, "integration");
  const {
    rows: [row],
  } = await db.query<{ slot: string; task_enc: Buffer }>(
    "SELECT slot,task_enc FROM crm.runway_render WHERE workspace_id='studio'",
  );
  assert.equal(
    integration.open(row.slot, "integration.runway.task", row.task_enc),
    task,
  );
  const support = await loadWorkspaceKey(db, key, workspace, "support");
  const {
    rows: [grant],
  } = await db.query<{ id: string; reason_enc: Buffer }>(
    "SELECT id,reason_enc FROM iam.support_grant WHERE workspace_id='studio' AND revoked_at IS NOT NULL",
  );
  assert.equal(
    support.open(grant.id, "support.reason", grant.reason_enc),
    "Ticket 175",
  );
}

export async function rehearseRotation(
  f: Fixture,
  store: CrmStore,
  app: Database,
) {
  const { root, key, dir, appUrl, identityUrl, workerUrl, token } = f;
  const secret = "demo-" + randomUUID();
  await store.manage(token, workspace, "integrations", {
    provider: "scenario",
    action: "connect",
    revision: 0,
    config: { project: "demo-rotation-target" },
    credentials: { keyId: "demo-rotation", secret },
  });
  await store.execute(token, workspace, "POST", {
    name: "Rotation canary",
    email,
  });
  const slot = randomUUID();
  const api = await loadWorkspaceKey(root, key, workspace, "integration");
  await root.query(
    `INSERT INTO crm.runway_render(workspace_id,slot,actor_id,approval,state,task_enc)
    SELECT 'studio',$1,user_id,repeat('a',64),'running',$2 FROM iam.membership
    WHERE workspace_id='studio' AND role='admin'`,
    [slot, api.seal(slot, "integration.runway.task", task)],
  );
  const old = await loadWorkspaceKey(root, key, workspace, "records");
  const contact = await crmRepository(root, workspace, old).findByEmail(email);
  assert.ok(contact);
  await store.manage(token, workspace, "records", {
    action: "add",
    contactId: contact.id,
    companyName: "Rotation company",
    item: { kind: "link", role: "Billing" },
  });
  const field = {
    kind: "field",
    name: "Contract balance",
    value: 0,
    restricted: true,
  };
  await store.manage(token, workspace, "records", {
    action: "add",
    contactId: contact.id,
    item: field,
  });
  const rotate = (tx: Transaction) => rotateWorkspace(tx, key, workspace, 1);
  const other = await root.query(
    "SELECT wrapped FROM crm.workspace_key WHERE workspace_id<>'studio' ORDER BY workspace_id,purpose",
  );
  await assert.rejects(
    root.transaction(async (tx) => {
      await tx.exec(`UPDATE crm.integration SET credentials_enc=(
      SELECT credentials_enc FROM crm.integration WHERE workspace_id<>'studio' AND provider='scenario'
    ) WHERE workspace_id='studio'`);
      await rotate(tx);
    }),
    /authenticate/,
  );
  assert.deepEqual(await generation(root), [1, 1, 1]);

  // A concurrent maintenance request must fail immediately, even before any keys change.
  await inWorkspace(app, token, workspace, async (tx) => {
    await tx.query("SELECT generation FROM crm.workspace_key");
    await assert.rejects(root.transaction(rotate), { code: "55P03" });
  });

  // Simulate a missing row during the second census in a rolled-back test transaction.
  await assert.rejects(
    root.transaction(async (tx) => {
      await tx.exec(`CREATE FUNCTION pg_temp.omit_task() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN NEW.state='unknown'; NEW.task_enc=NULL; RETURN NEW; END $$;
      CREATE TRIGGER omit BEFORE UPDATE ON crm.runway_render FOR EACH ROW EXECUTE FUNCTION pg_temp.omit_task()`);
      await rotate(tx);
    }),
    /census changed/,
  );

  const child = (env: Record<string, string>) =>
    run(
      process.execPath,
      ["--import", "tsx", "tests/data/rotation-client.mts"],
      {
        env: { NODE_ENV: "test", PATH: process.env.PATH, ...env },
        timeout: 35000,
      },
    );
  const client = {
    APP: appUrl,
    IDENTITY: identityUrl,
    DIRECTORY: dir,
    SESSION: token,
  };
  let readers: Promise<PromiseSettledResult<unknown>[]> | undefined;
  await assert.rejects(
    root.transaction(async (tx) => {
      await rotate(tx);
      readers = Promise.allSettled([
        child({ ...client, CLIENT: "A" }),
        child({ ...client, CLIENT: "B" }),
        child({ WORKER: workerUrl }),
      ]);
      await waitForReaders(tx);
      throw Error("Interrupt before commit");
    }),
    /Interrupt before commit/,
  );
  for (const result of (await readers)!) {
    if (result.status === "rejected") throw result.reason;
  }
  assert.deepEqual(await generation(root), [1, 1, 1]);
  const before = await store.execute(token, workspace, "GET");
  assert.equal(
    before.contacts.filter((c) => c.name.startsWith("Rotation client ")).length,
    2,
  );

  const data = join(dir, "maintenance");
  await mkdir(data);
  // An old transaction can establish its snapshot before it ever touches
  // a locked table. A new row has no update conflict to protect it.
  await assert.rejects(
    app.transaction(async (tx) => {
      await tx.exec(
        "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ; SET LOCAL ROLE app_user",
      );
      await tx.query("SELECT * FROM crm.session_scope($1)", [digest(token)]);
      await tx.query("SELECT set_config('app.tenant_id',$1,true)", [workspace]);
      const { stdout } = await run(
        process.execPath,
        ["--import", "tsx", "scripts/rotate-workspace.mts", workspace, "1"],
        {
          env: {
            NODE_ENV: "test",
            PATH: process.env.PATH,
            GROOVY_MIGRATION_URL: f.url,
            GROOVY_MASTER_KEY_FILE: join(dir, "master.key"),
            GROOVY_DATA_DIR: data,
          },
        },
      );
      assert.match(stdout, /Committed workspace key rotation/);
      await crmRepository(tx, workspace, old).save({ name: "Old snapshot" });
      throw Error("Obsolete writer was admitted");
    }),
    { code: "0A000" },
  );
  await assert.rejects(
    root.transaction(rotate),
    /Unexpected active generation/,
  );
  await verifyCurrent(root, key);
  const records = (await store.manage(token, workspace, "records", {
    action: "search",
    filter: field,
  })) as { ids: string[]; companies: { name: string }[] };
  assert.deepEqual(records.ids, [contact.id]);
  assert.equal(records.companies[0].name, "Rotation company");
  assert.deepEqual(await store.execute(token, workspace, "GET"), before);
  await assert.rejects(
    inWorkspace(app, token, workspace, (tx) =>
      tx.query("UPDATE crm.contact SET name_enc=$1 WHERE id=$2", [
        old.seal(contact.id, "contact.name", "Stale"),
        contact.id,
      ]),
    ),
    { code: "23514" },
  );
  assert.deepEqual(
    await root.query(
      "SELECT wrapped FROM crm.workspace_key WHERE workspace_id<>'studio' ORDER BY workspace_id,purpose",
    ),
    other,
  );
  const checked = (await store.manage(token, workspace, "integrations", {
    action: "probe",
    provider: "scenario",
    revision: 1,
  })) as Integration[];
  assert.equal(checked[1].health, "verified");
  assert.ok(!JSON.stringify(checked).includes(secret));
  for (const [table, canaries] of [
    ["crm.contact", [email, "Rotation canary"]],
    ["crm.record_item", ["Contract balance", "Billing"]],
    ["crm.company", ["Rotation company"]],
    ["crm.integration", [secret, "demo-rotation-target"]],
    ["iam.support_grant", ["Ticket 175"]],
    ["crm.runway_render", [task]],
  ] as const) {
    const { rows } = await root.query<Record<string, unknown>>(
      "SELECT * FROM " + table + " WHERE workspace_id='studio'",
    );
    assert.ok(rows.length);
    for (const value of rows.flatMap((row) => Object.values(row))) {
      for (const canary of canaries)
        assert.ok(
          !(Buffer.isBuffer(value)
            ? value.includes(canary)
            : String(value).includes(canary)),
        );
    }
  }
}

// A physical database snapshot on the disposable cluster. No delivery credentials
// or remote connections. The backup itself never permits connections.
export async function rehearseRestore(f: Fixture) {
  const { root, dir, appUrl, identityUrl, token, rep, key } = f;
  const {
    rows: [{ id }],
  } = await root.query<{ id: string }>(
    "SELECT id FROM iam.membership WHERE role='editor' AND workspace_id='studio'",
  );
  const change = { action: "revoke", id };
  const source = await openStore(dir, appUrl, identityUrl);
  try {
    await source.manage(token, workspace, "team", { action: "restore", id });
    await source.execute(rep, workspace, "POST", { name: "Before backup" });
  } finally {
    await source.close();
  }
  const unique = randomBytes(8).toString("hex");
  const backup = "backup_" + unique,
    restored = "restored_" + unique;
  const {
    rows: [{ name }],
  } = await root.query<{ name: string }>(
    "SELECT quote_ident(current_database()) AS name",
  );
  await root.exec(
    `CREATE DATABASE ${backup} WITH TEMPLATE ${name} ALLOW_CONNECTIONS false`,
  );
  const live = await openStore(dir, appUrl, identityUrl);
  try {
    await live.manage(token, workspace, "team", change);
    await assert.rejects(live.execute(rep, workspace, "GET"), { status: 403 });
  } finally {
    await live.close();
  }
  await root.exec(`CREATE DATABASE ${restored} WITH TEMPLATE ${backup}`);
  const copy = (url: string) => new URL("/" + restored, url).href;
  const admin = postgres(copy(f.url), 1);
  try {
    await verifyInventory(admin);
    await assert.rejects(
      verifyKey(admin, randomBytes(32), true),
      /verification failed/,
    );
    await verifyKey(admin, key, true);
    await verifyCurrent(admin, key);
    const snapshot = await openStore(dir, copy(appUrl), copy(identityUrl));
    try {
      // Replay the post-backup decision before admitting any user or job.
      const granted = await admin.query(
        "SELECT FROM iam.membership WHERE id=$1 AND NOT revoked",
        [id],
      );
      assert.equal(granted.rows.length, 1);
      await snapshot.manage(token, workspace, "team", change);
      await assert.rejects(snapshot.execute(rep, workspace, "GET"), {
        status: 403,
      });
      const { rows } = await admin.query(
        `SELECT state,failure FROM jobs.outbox WHERE workspace_id='studio'
        AND actor_id=(SELECT user_id FROM iam.membership WHERE id=$1)`,
        [id],
      );
      assert.ok(
        rows.length &&
          rows.every(
            (r) => r.state === "paused" && r.failure === "access_changed",
          ),
      );
      const data = await snapshot.execute(token, workspace, "GET");
      assert.ok(data.contacts.some((c) => c.name === "Before backup"));
      await snapshot.execute(token, workspace, "POST", {
        name: "Restore only",
      });
    } finally {
      await snapshot.close();
    }
    const original = await openStore(dir, appUrl, identityUrl);
    try {
      assert.ok(
        !(await original.execute(token, workspace, "GET")).contacts.some(
          (c) => c.name === "Restore only",
        ),
      );
    } finally {
      await original.close();
    }
  } finally {
    await admin.close();
  }
}
