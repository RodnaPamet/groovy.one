import { maintainContacts } from "../../src/server/disposition";
import { rehearseRotation, rehearseRestore } from "./recovery";
import { integrations, type Integration } from "../../src/server/integrations";
import { loadWorkspaceKey } from "../../src/server/workspace-keys";
import { verifyInventory, verifyRoles } from "./policy-inventory";
import { claim, finish } from "../../src/server/jobs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { postgres, checkLogin } from "../../src/server/postgres";
import {
  bootstrap,
  demoStore,
  inWorkspace,
  openStore,
} from "../../src/server/store";
import { registerOwner } from "./owner";
import { verifyKey } from "../../src/server/key-binding";
import { digest, totp, newToken } from "../../src/server/credentials";

test("PostgreSQL pool resets scope and enforces live grants on every checkout", async (t) => {
  const url = process.env.GROOVY_TEST_POSTGRES;
  assert.ok(
    url,
    "Point GROOVY_TEST_POSTGRES at a disposable empty PostgreSQL 17 cluster",
  );
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(url).hostname));
  const root = postgres(url, 1);
  t.after(() => root.close());
  assert.deepEqual(
    (
      await root.query(
        "SELECT FROM pg_namespace WHERE nspname IN ('iam','crm')",
      )
    ).rows,
    [],
  );
  const dir = await mkdtemp(join(tmpdir(), "groovy-pg-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  delete process.env.GROOVY_MASTER_KEY_FILE;
  const key = randomBytes(32);
  await writeFile(join(dir, "master.key"), key, { mode: 0o600 });
  await bootstrap(root, key);
  await root.exec("RESET ROLE");
  await t.test(
    "every migrated relation, role and policy matches its reviewed classification",
    async () => {
      await verifyRoles(root);
      await verifyInventory(root);
    },
  );
  await t.test(
    "the inventory rejects drift even when a policy keeps its original name",
    async () => {
      // All changes are local to the disposable test cluster and rolled back.
      const probes: [string, RegExp][] = [
        [
          `CREATE SCHEMA new_feature;
           CREATE TABLE new_feature.unclassified (workspace_id text NOT NULL);
           ALTER TABLE new_feature.unclassified ENABLE ROW LEVEL SECURITY;
           ALTER TABLE new_feature.unclassified FORCE ROW LEVEL SECURITY`,
          /exactly one classification/,
        ],
        [
          "CREATE VIEW iam.unclassified AS SELECT 1 AS value",
          /exactly one classification/,
        ],
        [
          "ALTER TABLE crm.contact NO FORCE ROW LEVEL SECURITY",
          /crm.contact FORCE RLS/,
        ],
        [
          "ALTER POLICY read_granted ON crm.contact USING (false)",
          /crm.contact policies/,
        ],
        ["ALTER TABLE crm.contact ADD COLUMN extra text", /Every field/],
        [
          "ALTER TABLE crm.contact DISABLE TRIGGER active_generation",
          /contact triggers/,
        ],
        ["REVOKE INSERT ON iam.audit FROM access_user", /iam.audit grants/],
        [
          "ALTER VIEW iam.effective_access RESET (security_invoker)",
          /effective_access options/,
        ],
        [
          "ALTER TABLE iam.membership DISABLE TRIGGER suspend_jobs",
          /membership triggers/,
        ],
        [
          "ALTER FUNCTION crm.has_access(text,text) RESET search_path",
          /has_access.*search path/,
        ],
      ];
      for (const [sql, message] of probes) {
        await assert.rejects(
          root.transaction(async (tx) => {
            await tx.exec(sql);
            await verifyInventory(tx);
            throw Error("Inventory missed drift");
          }),
          message,
        );
      }
      await assert.rejects(
        root.transaction(async (tx) => {
          await tx.exec("REVOKE job_user FROM groovy_worker");
          await verifyRoles(tx);
          throw Error("Inventory missed a role change");
        }),
        /Role membership/,
      );
      await verifyInventory(root);
      await verifyRoles(root);
    },
  );
  await root.transaction(async (tx) => {
    await tx.exec("DELETE FROM iam.key_binding");
    await assert.rejects(verifyKey(tx, key, true), /verification failed/);
    await verifyKey(tx, key);
  });
  async function login(name: string) {
    const u = new URL(url!);
    u.username = "groovy_" + name;
    u.password = newToken();
    await root.exec(
      "ALTER ROLE groovy_" + name + " LOGIN PASSWORD '" + u.password + "'",
    );
    return u.href;
  }
  const appUrl = await login("app"),
    identityUrl = await login("identity"),
    workerUrl = await login("worker");
  const app = postgres(appUrl, 1),
    worker = postgres(workerUrl, 1);
  t.after(async () => {
    if (!app.closed) await app.close();
    if (!worker.closed) await worker.close();
  });
  assert.equal(app.closed, false);
  assert.equal((await app.query("RESET ROLE")).affectedRows, 0);
  await checkLogin(worker, "groovy_worker");
  await assert.rejects(openStore(dir, appUrl, ""), /Both/);
  await assert.rejects(openStore(dir, url, identityUrl), /Unsafe/);
  for (const pool of [app, worker]) {
    await assert.rejects(pool.exec("SET ROLE access_user"), { code: "42501" });
    await assert.rejects(pool.query("SELECT * FROM iam.session"), {
      code: "42501",
    });
  }
  const store = await openStore(dir, appUrl, identityUrl);
  t.after(async () => {
    if (!store.db.closed) await store.close();
  });
  const token = await registerOwner(store, dir);
  // Exercise the same pool selection as the Next.js routes, including a
  // second instance using its default data directory and an external key.
  const cwd = process.cwd();
  try {
    process.chdir(await mkdtemp(join(dir, "runtime-")));
    delete process.env.GROOVY_DATA_DIR;
    process.env.GROOVY_MASTER_KEY_FILE = join(dir, "master.key");
    process.env.GROOVY_APP_URL = appUrl;
    process.env.GROOVY_IDENTITY_URL = identityUrl;
    const runtime = await demoStore();
    assert.equal(await demoStore(), runtime);
    t.after(async () => {
      if (!runtime.db.closed) await runtime.close();
    });
    assert.equal(
      (await runtime.execute(token, "studio", "GET")).contacts.length,
      20,
    );
  } finally {
    process.chdir(cwd);
    delete process.env.GROOVY_MASTER_KEY_FILE;
    delete process.env.GROOVY_APP_URL;
    delete process.env.GROOVY_IDENTITY_URL;
  }
  const second = await store.provision(token, {
    action: "agency",
    agencyName: "North",
    clientName: "North A",
    requestId: randomUUID(),
  });
  const third = await store.provision(token, {
    action: "client",
    agencyId: second.agencyId,
    clientName: "North B",
    requestId: randomUUID(),
  });
  const ids = ["studio", second.workspaceId, "harbor", third.workspaceId];
  for (const id of ids)
    await store.execute(token, id, "POST", { name: "Probe " + id });
  await t.test(
    "the pooled runtime sees only authorized key purposes and cannot change keys",
    async () => {
      const select =
        "SELECT workspace_id,purpose FROM crm.workspace_key ORDER BY purpose";
      await app.transaction(async (tx) => {
        await tx.exec("SET LOCAL ROLE app_user");
        assert.deepEqual((await tx.query(select)).rows, []);
      });
      for (const id of ids) {
        await inWorkspace(app, token, id, async (tx) => {
          assert.deepEqual((await tx.query(select)).rows, [
            { workspace_id: id, purpose: "integration" },
            { workspace_id: id, purpose: "records" },
          ]);
        });
      }
      await assert.rejects(
        inWorkspace(app, token, "studio", (tx) =>
          tx.query(
            "UPDATE crm.workspace_key SET status='retired' WHERE workspace_id='harbor'",
          ),
        ),
        { code: "42501" },
      );
      await assert.rejects(
        worker.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE job_user");
          await tx.query(select);
        }),
        { code: "42501" },
      );
    },
  );
  await t.test(
    "lost keys block reads, writes and integration commands without replacing the key",
    async () => {
      const where =
        "WHERE workspace_id='studio' AND purpose IN ('records','integration')";
      const before = await root.query("SELECT count(*) FROM jobs.outbox");
      await root.exec("UPDATE crm.workspace_key SET status='retired' " + where);
      try {
        await assert.rejects(
          store.execute(token, "studio", "GET"),
          /Workspace key unavailable/,
        );
        await assert.rejects(
          store.execute(token, "studio", "POST", { name: "Never stored" }),
          /Workspace key unavailable/,
        );
        await assert.rejects(
          store.manage(token, "studio", "integrations", {
            action: "probe",
            provider: "scenario",
            revision: 0,
          }),
          /Workspace key unavailable/,
        );
        assert.deepEqual(
          await root.query("SELECT count(*) FROM jobs.outbox"),
          before,
        );
        assert.equal(
          (
            await root.query(
              "SELECT * FROM crm.workspace_key " +
                where +
                " AND status='active'",
            )
          ).rows.length,
          0,
        );
        assert.equal(
          (await store.execute(token, "harbor", "GET")).contacts[0].name,
          "Probe harbor",
        );
      } finally {
        await root.exec(
          "UPDATE crm.workspace_key SET status='active' " + where,
        );
      }
      assert.equal(
        (await store.execute(token, "studio", "GET")).contacts.length,
        21,
      );
    },
  );
  await t.test(
    "raw writes cannot substitute stale generation headers",
    async () => {
      await assert.rejects(
        inWorkspace(app, token, "studio", (tx) =>
          tx.query(
            "UPDATE crm.contact SET notes_enc=set_byte(notes_enc,4,2) WHERE workspace_id='studio'",
          ),
        ),
        { code: "23514" },
      );
    },
  );
  const worker2 = postgres(workerUrl, 1);
  t.after(async () => {
    if (!worker2.closed) await worker2.close();
  });
  const leases = await Promise.all([claim(worker), claim(worker2)]);
  assert.ok(leases[0] && leases[1]);
  assert.notEqual(leases[0].id, leases[1].id);
  const concurrent = await Promise.all([
    finish(worker, leases[0], "done"),
    finish(worker2, leases[0], "done"),
  ]);
  assert.deepEqual(concurrent.sort(), [false, true]);
  await root.exec("UPDATE iam.account SET disabled=true");
  await root.exec("UPDATE iam.account SET disabled=false");
  assert.equal(await finish(worker, leases[1], "done"), false);
  assert.equal(await claim(worker), undefined);
  await assert.rejects(worker.query("SELECT * FROM crm.contact"), {
    code: "42501",
  });

  const supportCode = newToken();
  await writeFile(
    join(dir, "support-setup.json"),
    JSON.stringify({
      hash: digest(supportCode),
      expiresAt: Date.now() + 60000,
    }),
    { mode: 0o600 },
  );
  const enrollment = await store.session("", {
    action: "prepare",
    code: supportCode,
  });
  const otp = totp(
    (enrollment.data as { secret: string }).secret,
    Math.floor(Date.now() / 30000),
  );
  const email = "support@example.test";
  const { token: supportToken } = await store.session("", {
    action: "register",
    email,
    code: supportCode,
    otp,
    password: newToken(),
  });
  assert.ok(supportToken);
  const createGrant = () =>
    store.support(token, {
      action: "approve",
      email,
      workspace: "studio",
      reason: "Ticket 175",
    });
  const approvals = await Promise.allSettled([createGrant(), createGrant()]);
  assert.equal(approvals.filter((a) => a.status === "fulfilled").length, 1);
  const grants = (await store.support(supportToken, { action: "inbox" })) as {
    id: string;
  }[];
  assert.equal(grants.length, 1);
  const id = grants[0].id;
  const visit = () => store.support(supportToken, { action: "read", id });
  assert.equal(
    ((await visit()) as { contacts: unknown[] }).contacts.length,
    21,
  );
  await store.support(token, { action: "revoke", workspace: "studio", id });
  await assert.rejects(visit(), { status: 403 });
  await assert.rejects(app.exec("SET ROLE support_viewer"), { code: "42501" });
  const membership = (await store.manage(token, "studio", "team", {
    action: "invite",
    email: "rep@example.test",
    role: "editor",
  })) as { code: string };
  const { token: rep } = await store.session("", {
    action: "register",
    code: membership.code,
    email: "rep@example.test",
    password: newToken(),
  });
  assert.ok(rep);
  await t.test(
    "each denied privileged operation leaves one redacted decision for the actor",
    async () => {
      const { id: actor } = (await store.session(rep)).data as { id: string };
      const marker = "audit-canary-" + randomUUID();
      const denied = { status: 403, code: "ACCESS_DENIED" };
      const names = [
        "crm.read",
        "crm.create",
        "crm.edit",
        "agency.staff",
        "support.access",
        "portfolio.create",
      ];
      for (const method of ["GET", "POST", "PATCH"] as const)
        await assert.rejects(
          store.execute(rep, second.workspaceId, method, { name: marker }),
          denied,
        );
      for (const area of ["team", "integrations", "jobs"] as const) {
        names.push(area + ".read", area + ".change");
        await assert.rejects(store.manage(rep, "studio", area), denied);
        await assert.rejects(
          store.manage(rep, "studio", area, { secret: marker }),
          denied,
        );
      }
      await assert.rejects(
        store.staff(rep, { action: "list", agencyId: "primary" }),
        denied,
      );
      await assert.rejects(
        store.support(rep, {
          action: "approve",
          workspace: "studio",
          email,
          reason: marker,
        }),
        denied,
      );
      await assert.rejects(
        store.provision(rep, {
          action: "client",
          agencyId: "primary",
          requestId: randomUUID(),
          clientName: marker,
        }),
        denied,
      );
      const { rows } = await root.query<{
        action: string;
        request_id: string;
        workspace_id: string | null;
      }>(
        "SELECT * FROM iam.audit WHERE actor_id=$1 AND result='ACCESS_DENIED'",
        [actor],
      );
      assert.deepEqual(rows.map((r) => r.action).sort(), names.sort());
      assert.equal(new Set(rows.map((r) => r.request_id)).size, names.length);
      assert.ok(rows.every((r) => r.workspace_id === null));
      const serialized = JSON.stringify(rows);
      for (const sensitive of [
        marker,
        email,
        second.workspaceId,
        rep,
        digest(rep),
        "rep@example.test",
      ])
        assert.ok(!serialized.includes(sensitive));
    },
  );
  await t.test(
    "turning off agency delegation suspends work and preserves the independent grant",
    async () => {
      await store.staff(token, {
        action: "add",
        agencyId: "primary",
        email: "rep@example.test",
        assignments: [{ workspaceId: "harbor", role: "editor" }],
      });
      await store.execute(rep, "harbor", "POST", { name: "Delegated work" });
      const lease = await claim(worker);
      assert.ok(lease && lease.workspace === "harbor");
      // Operators control this prototype entitlement. All end-user changes
      // above go through the public store, including the direct team grant.
      await root.exec(
        "UPDATE iam.agency SET staff_enabled=false WHERE id='primary'",
      );
      await assert.rejects(store.execute(rep, "harbor", "GET"), {
        status: 403,
      });
      assert.equal(
        (await store.execute(rep, "studio", "GET")).workspaceId,
        "studio",
      );
      await root.exec(
        "UPDATE iam.agency SET staff_enabled=true WHERE id='primary'",
      );
      await assert.rejects(store.execute(rep, "harbor", "GET"), {
        status: 403,
      });
      assert.equal(await finish(worker, lease, "done"), false);
      assert.equal(await claim(worker), undefined);
      const { rows } = await root.query(
        "SELECT state,failure,lease FROM jobs.outbox WHERE id=$1",
        [lease.id],
      );
      assert.deepEqual(rows, [
        { state: "paused", failure: "access_changed", lease: null },
      ]);
      await inWorkspace(app, rep, "studio", async (tx) => {
        assert.deepEqual(
          (await tx.query("SELECT workspace_id,purpose FROM crm.workspace_key"))
            .rows,
          [{ workspace_id: "studio", purpose: "records" }],
        );
        const { rows } = await tx.query(`
        SELECT count(*)::int AS visible,
          count(*) FILTER (WHERE workspace_id <> 'studio')::int AS foreign_rows,
          (SELECT count(*)::int FROM jobs.outbox) AS admin_jobs,
          (SELECT count(*)::int FROM crm.integration) AS admin_connections
        FROM crm.contact`);
        assert.deepEqual(rows, [
          { visible: 21, foreign_rows: 0, admin_jobs: 0, admin_connections: 0 },
        ]);
      });
    },
  );
  await assert.rejects(store.execute(rep, "harbor", "GET"), { status: 403 });
  await assert.rejects(store.execute("expired", "studio", "GET"), {
    status: 401,
  });
  const rollback = new Error("planned rollback");
  for (let i = 0; i < 1000; i++) {
    const id = ids[i % 4],
      foreign = ids[(i + 1) % 4];
    const attempt = inWorkspace(app, token, id, async (tx) => {
      const visible = await tx.query(
        "SELECT DISTINCT workspace_id FROM crm.contact",
      );
      assert.deepEqual(visible.rows, [{ workspace_id: id }]);
      assert.equal(
        (
          await tx.query(
            "UPDATE crm.contact SET version=version+1 WHERE workspace_id=$1",
            [foreign],
          )
        ).affectedRows,
        0,
      );
      if (i % 10 < 2) {
        // Both a conflicting insert and an ordinary update must stay scoped.
        const upsert = `INSERT INTO crm.contact
          SELECT $1,id,name_enc,email_enc,phone_enc,company_enc,owner_enc,source_enc,notes_enc,email_index,version,created_at
          FROM crm.contact WHERE workspace_id=$2 ORDER BY id LIMIT 1
          ON CONFLICT (workspace_id,id) DO UPDATE SET notes_enc=excluded.notes_enc RETURNING workspace_id`;
        assert.deepEqual((await tx.query(upsert, [id, id])).rows, [
          { workspace_id: id },
        ]);
        await tx.exec("SAVEPOINT denied");
        await assert.rejects(tx.query(upsert, [foreign, id]), {
          code: "42501",
        });
        await tx.exec("ROLLBACK TO SAVEPOINT denied");
      }
      if (i % 5 === 0) throw rollback;
    });
    if (i % 5 === 0) await assert.rejects(attempt, rollback);
    else await attempt;
    assert.deepEqual(
      (
        await app.query(
          "SELECT current_user AS login,nullif(current_setting('app.tenant_id',true),'') AS tenant,nullif(current_setting('app.actor_id',true),'') AS actor,nullif(current_setting('app.request_id',true),'') AS request,nullif(current_setting('app.session_hash',true),'') AS session",
        )
      ).rows,
      [
        {
          login: "groovy_app",
          tenant: null,
          actor: null,
          request: null,
          session: null,
        },
      ],
    );
  }
  await root.exec("UPDATE iam.membership SET revoked=true WHERE role='editor'");
  await assert.rejects(store.execute(rep, "studio", "GET"), { status: 403 });
  assert.equal(
    (await store.execute(token, "studio", "GET")).contacts[0].name,
    "Probe studio",
  );

  await t.test(
    "a revoked administrator cannot dispatch or commit a check, and earlier receipts survive",
    async () => {
      const workspace = third.workspaceId;
      const provider = "scenario";
      const manage = (body?: unknown) =>
        store.manage(token, workspace, "integrations", body) as Promise<
          Integration[]
        >;
      await manage({
        action: "connect",
        provider,
        revision: 0,
        config: { project: "demo-scope-3928" },
      });
      const checked = (
        await manage({ action: "probe", provider, revision: 1 })
      )[1];
      assert.equal(checked.health, "verified");
      assert.ok(checked.history[0].checkId);
      await manage({ action: "rotate", provider, revision: 2 });
      const setRevoked = async (revoked: boolean) => {
        await root.query(
          "UPDATE iam.membership SET revoked=$2 WHERE workspace_id=$1 AND role='admin'",
          [workspace, revoked],
        );
      };
      let calls = 0;
      for (const stage of ["integrations.dispatch", "integrations.complete"]) {
        // The service releases its database connection between authorization,
        // dispatch and completion. Revoke the grant at each boundary.
        try {
          await assert.rejects(
            integrations(
              async (action, use) => {
                if (action === stage) await setRevoked(true);
                return inWorkspace(
                  app,
                  token,
                  workspace,
                  async (tx, scope) =>
                    use(
                      tx,
                      scope.actor,
                      await loadWorkspaceKey(tx, key, workspace, "integration"),
                    ),
                  "admin",
                  action,
                  root,
                );
              },
              workspace,
              { action: "probe", provider, revision: 3 },
              async (input) => {
                calls++;
                assert.deepEqual(input, { provider, offline: false });
                return {
                  status: 200,
                  body: Buffer.from(JSON.stringify({ provider, ok: true })),
                };
              },
            ),
            { code: "ACCESS_DENIED" },
          );
        } finally {
          await setRevoked(false);
        }
        assert.equal(calls, stage === "integrations.dispatch" ? 0 : 1);
        const restored = (await manage())[1];
        assert.equal(restored.revision, 3);
        assert.equal(restored.health, "unchecked");
        assert.deepEqual(restored.history.slice(1), checked.history);
        // Advance the expired grant only in this disposable test database.
        await root.query(
          "UPDATE crm.integration_probe SET started_at=started_at-interval '20 seconds' WHERE workspace_id=$1 AND revision=3",
          [workspace],
        );
      }
      await inWorkspace(app, token, workspace, async (tx) => {
        const starts = await tx.query(
          "SELECT DISTINCT workspace_id,id FROM crm.integration_probe",
        );
        assert.equal(starts.rows.length, 3);
        assert.ok(starts.rows.every((row) => row.workspace_id === workspace));
      });
      await inWorkspace(app, token, "studio", async (tx) => {
        assert.deepEqual(
          (await tx.query("SELECT * FROM crm.integration_probe")).rows,
          [],
        );
      });
      await assert.rejects(
        inWorkspace(app, token, workspace, (tx) =>
          tx.query("UPDATE crm.integration_probe SET revision=4"),
        ),
        { code: "42501" },
      );
      await assert.rejects(
        inWorkspace(app, token, workspace, (tx) =>
          tx.query(
            "INSERT INTO crm.integration_probe(workspace_id,provider,id,actor_id,binding_id,revision) SELECT workspace_id,provider,gen_random_uuid(),gen_random_uuid(),binding_id,revision FROM crm.integration WHERE workspace_id=$1",
            [workspace],
          ),
        ),
        { code: "42501" },
      );
    },
  );
  await t.test(
    "concurrent import retries produce one contact and one receipt",
    async () => {
      const input = {
        source: "Booking fixture",
        region: "BG",
        rows: [
          {
            name: "Import concurrency",
            email: "",
            external: "replay",
            phone: "0888 123 456",
            company: "",
            malformed: false,
          },
        ],
      };
      const run = (body: object) =>
        store.manage(token, "studio", "imports", body) as Promise<
          import("../../src/server/imports").Preview
        >;
      const { stamp, rows } = await run({ action: "preview", input });
      assert.equal(rows[0].normalized?.phone, "+359888123456");
      const commit = { action: "commit", input, stamp, choices: ["new"] };
      const results = await Promise.all([run(commit), run(commit)]);
      assert.deepEqual(results[0], results[1]);
      assert.equal(results[0].rows[0].state, "created");
      assert.equal(
        (await root.query("SELECT * FROM crm.import_entry")).rows.length,
        1,
      );
      assert.equal(
        (await store.execute(token, "studio", "GET")).contacts.filter(
          (c) => c.name === "Import concurrency",
        ).length,
        1,
      );
    },
  );
  await t.test(
    "concurrent preference decisions yield one event and one invalidation",
    async () => {
      const [person] = (
        await store.execute(token, "studio", "GET")
      ).contacts.filter((c) => c.name === "Import concurrency");
      const run = (body: object) =>
        store.manage(token, "studio", "preferences", body) as Promise<
          import("../../src/server/preferences").PreferenceView
        >;
      const query = {
        action: "check",
        contactId: person.id,
        sender: "main",
        purpose: "marketing",
      };
      const view = await run(query);
      const change = {
        ...query,
        point: view.selected,
        revision: view.revision,
        action: "suppress",
        policy: "v2",
        evidence: "review-1",
      };
      const attempts = await Promise.allSettled([run(change), run(change)]);
      assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
      const rejected = attempts.find((r) => r.status === "rejected")!;
      assert.equal(rejected.reason.code, "PREFERENCE_CHANGED");
      assert.equal((await run(query)).reason, "suppressed");
      assert.equal(
        (
          await root.query(
            "SELECT * FROM jobs.outbox WHERE kind='preference.changed'",
          )
        ).rows.length,
        1,
      );
    },
  );
  await t.test(
    "only offline maintenance with live admin access can place or release a hold",
    async () => {
      const [person] = (await store.execute(token, "studio", "GET")).contacts;
      const hold = {
        action: "hold",
        contactId: person.id,
        version: person.version,
      };
      await assert.rejects(maintainContacts(app, key, token, "studio", hold), {
        code: "42501",
      });
      assert.equal(
        (await maintainContacts(root, key, token, "studio", hold))[0].result,
        "hold",
      );
      assert.equal(
        (
          await maintainContacts(root, key, token, "studio", {
            ...hold,
            action: "release",
          })
        )[0].result,
        "release",
      );
    },
  );
  await t.test("overlapping batches commit only the winning set", async () => {
    const contactId = (await store.execute(token, "studio", "GET")).contacts[0]
      .id;
    const run = (body: object) =>
      store.manage(token, "studio", "pipelines", body);
    const items = [];
    for (const title of ["Alpha", "Beta", "Gamma"])
      items.push(
        (await run({
          action: "createDeal",
          contactId,
          title,
          stageId: "new",
          currency: "JPY",
          amountMinor: 100,
          probability: 50,
        })) as { id: string; version: number },
      );
    const outcomes = await Promise.allSettled([
      run({
        action: "bulk",
        items: [items[0], items[1]],
        stageId: "qualified",
      }),
      run({ action: "bulk", items: [items[2], items[1]], stageId: "won" }),
    ]);
    assert.equal(outcomes.filter((r) => r.status === "fulfilled").length, 1);
    assert.ok(
      outcomes.some((r) => r.status === "rejected" && r.reason.status === 409),
    );
    const ids = items.map((d) => d.id);
    for (const table of ["crm.stage_change", "jobs.outbox"]) {
      const result = await root.query(
        "SELECT opportunity_id FROM " +
          table +
          " WHERE opportunity_id=ANY($1::uuid[])",
        [ids],
      );
      assert.equal(result.rows.length, 5);
      assert.equal(
        result.rows.filter((r) => r.opportunity_id === ids[1]).length,
        2,
      );
    }
    const projected = await root.query(
      "SELECT stage_id FROM crm.opportunity WHERE id=ANY($1::uuid[]) ORDER BY stage_id",
      [ids],
    );
    assert.deepEqual(
      projected.rows.map((r) => r.stage_id),
      [
        "new",
        ...Array(2).fill(
          outcomes[0].status === "fulfilled" ? "qualified" : "won",
        ),
      ],
    );
  });
  await t.test("two concurrent moves commit one visit", async () => {
    const contactId = (await store.execute(token, "studio", "GET")).contacts[0]
      .id;
    const request = (body: object) =>
      store.manage(token, "studio", "pipelines", body);
    const { id } = (await request({
      action: "createDeal",
      contactId,
      title: "Concurrent",
      stageId: "new",
      currency: "EUR",
      amountMinor: 550,
      probability: 20,
    })) as { id: string };
    const outcomes = await Promise.allSettled(
      ["qualified", "won"].map((stageId) =>
        request({ action: "move", id, version: 1, stageId }),
      ),
    );
    assert.equal(outcomes.filter((r) => r.status === "fulfilled").length, 1);
    assert.ok(
      outcomes.some((r) => r.status === "rejected" && r.reason.status === 409),
    );
    assert.equal(
      (
        await root.query(
          "SELECT FROM crm.stage_change WHERE opportunity_id=$1",
          [id],
        )
      ).rows.length,
      2,
    );
  });
  await t.test(
    "concurrent handoffs produce one encrypted workday entry",
    async () => {
      const [person] = (await store.execute(token, "studio", "GET")).contacts;
      const task = {
        action: "create",
        contactId: person.id,
        dealId: person.opportunity.id,
        owner: null,
        title: "Synthetic follow-up",
        origin: randomUUID(),
        due: "2030-01-15",
      };
      const run = () =>
        store.manage(token, "studio", "workday", task) as Promise<{
          replay: boolean;
        }>;
      const results = await Promise.all([run(), run()]);
      assert.deepEqual(results.map((r) => r.replay).sort(), [false, true]);
      const queue = (await store.manage(token, "studio", "workday", {
        action: "queue",
      })) as { tasks: { origin: string }[] };
      assert.equal(
        queue.tasks.filter((t) => t.origin === task.origin).length,
        1,
      );
    },
  );
  await t.test(
    "a public receipt cannot inherit a pooled staff session",
    async () => {
      const result = (await store.manage(token, "studio", "forms", {
        action: "publish",
        previous: null,
        form: { title: "Contact", fields: ["email"], consent: "Please reply." },
      })) as { form: { id: string } };
      const id = result.form.id;
      const inquiry = {
        submissionId: randomUUID(),
        email: "canary@example.test",
        consent: true,
      };
      const deliveries = [];
      for (let batch = 0; batch < 10; batch++)
        deliveries.push(
          ...(await Promise.all(
            Array.from({ length: 10 }, () => store.intake(id, inquiry)),
          )),
        );
      assert.equal(deliveries.length, 100);
      assert.ok(
        deliveries.every(
          (result) => JSON.stringify(result) === '{"accepted":true}',
        ),
      );
      await assert.rejects(
        store.intake(id, {
          submissionId: randomUUID(),
          email: "canary@example.test",
          consent: true,
          workspace: "harbor",
        }),
        { status: 400 },
      );
      assert.equal(
        (
          await app.transaction(async (tx) => {
            await tx.exec("SET LOCAL ROLE app_user");
            return tx.query("SELECT * FROM crm.hosted_form");
          })
        ).rows.length,
        0,
      );
      const receipts = await root.query(
        "SELECT workspace_id FROM crm.form_receipt",
      );
      assert.deepEqual(receipts.rows, [{ workspace_id: "studio" }]);
      const forms = (body: object) =>
        store.manage(token, "studio", "forms", body);
      const inbox = (await forms({ action: "inbox" })) as {
        settings: { people: Record<string, string> };
      };
      const admin = Object.keys(inbox.settings.people)[0];
      await forms({
        action: "configureRoute",
        roster: [admin],
        start: 0,
        end: 24,
        minutes: 30,
        revision: 0,
      });
      const outcomes = async () =>
        (
          await root.query<{ deals: number; tasks: number }>(
            "SELECT (SELECT count(*)::int FROM crm.opportunity WHERE workspace_id='studio') AS deals,(SELECT count(*)::int FROM crm.record_item WHERE workspace_id='studio' AND revision=1 AND work_id IS NOT NULL) AS tasks",
          )
        ).rows[0];
      const before = await outcomes();
      await Promise.all([
        forms({ action: "process" }),
        forms({ action: "process" }),
      ]);
      await forms({ action: "process" });
      const after = await outcomes();
      assert.equal(after.deals, before.deals + 1);
      assert.equal(after.tasks, before.tasks + 1);
      const claims = await root.query(
        "SELECT c.owner_id FROM crm.lead_claim c JOIN crm.record_item t ON t.workspace_id=c.workspace_id AND t.work_id=c.receipt_id AND t.deal_id=c.deal_id AND t.revision=1",
      );
      assert.deepEqual(claims.rows, [{ owner_id: admin }]);
      await store.manage(token, "studio", "forms", {
        action: "withdraw",
        previous: id,
      });
      await assert.rejects(store.intake(id, undefined), { status: 410 });
    },
  );
  const fixture = {
    root,
    key,
    dir,
    url,
    appUrl,
    identityUrl,
    workerUrl,
    token,
    rep,
  };
  await t.test(
    "rotation rolls back with two blocked app processes and a worker, then resumes without stale writes",
    async () => {
      await rehearseRotation(fixture, store, app);
    },
  );
  await t.test(
    "a restored snapshot authenticates current keys and replays a later revocation before use",
    async () => {
      await Promise.all([
        store.close(),
        (await demoStore()).close(),
        app.close(),
        worker.close(),
        worker2.close(),
      ]);
      await rehearseRestore(fixture);
    },
  );
});
