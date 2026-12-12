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
    await app.close();
    await worker.close();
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
  t.after(() => store.close());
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
    t.after(() => runtime.close());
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
  const worker2 = postgres(workerUrl, 1);
  t.after(() => worker2.close());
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
  await assert.rejects(store.execute(rep, "harbor", "GET"), { status: 403 });
  await assert.rejects(store.execute("expired", "studio", "GET"), {
    status: 401,
  });
  const tables = await root.query<{ name: string; forced: boolean }>(
    `SELECT nspname||'.'||relname AS name,relrowsecurity AND relforcerowsecurity AS forced FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid WHERE nspname IN ('crm','iam','jobs') AND relkind IN ('r','p','v','m')`,
  );
  const directory = [
    "account",
    "agency",
    "agency_member",
    "agency_owner",
    "audit",
    "client",
    "effective_access",
    "enrollment",
    "key_binding",
    "membership",
    "portfolio_request",
    "session",
    "setup_receipt",
    "staff",
    "throttle",
  ].map((n) => "iam." + n);
  assert.deepEqual(
    tables.rows
      .filter((r) => !r.forced)
      .map((r) => r.name)
      .sort(),
    directory.sort(),
  );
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
});
