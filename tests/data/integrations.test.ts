import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { integrations } from "../../src/server/integrations";
import { workspaceCrypto } from "../../src/server/protection";

test("local video registry isolates clients, seals secrets, guards revisions and retains only safe history", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const admin = randomUUID();
  const colleague = randomUUID();
  const reader = randomUUID();
  const root = randomBytes(32);
  await db.exec(`
    CREATE ROLE app_user NOLOGIN NOSUPERUSER NOBYPASSRLS;
    CREATE SCHEMA crm;
    GRANT USAGE ON SCHEMA crm TO app_user;
    CREATE TABLE crm.workspace(workspace_id text PRIMARY KEY);
    INSERT INTO crm.workspace VALUES ('a'), ('b');
    CREATE FUNCTION crm.has_access(text, text) RETURNS boolean LANGUAGE sql AS $$
      SELECT $1 IN ('a', 'b') AND $2 = 'admin' AND
        current_setting('app.actor_id', true) IN ('${admin}', '${colleague}')
    $$;
  `);
  await db.exec(await readFile("db/003-integrations.sql", "utf8"));

  function run(body?: unknown, tenant = "a", actor = admin, workspace = tenant, claimedActor = actor) {
    return db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE app_user");
      await tx.query(`SELECT set_config('app.actor_id',$1,true),set_config('app.tenant_id',$2,true)`, [
        actor,
        tenant,
      ]);
      return integrations(tx, workspaceCrypto(root, workspace), workspace, claimedActor, body);
    });
  }
  const credentials = { keyId: "demo-auth-a", secret: "demo-abcdefghijklmnopqrstuvwxyz" };
  const config = { account: "demo-account-alfa" };
  const cmd = (action: string, revision: number) => ({ provider: "higgsfield", action, revision });
  const connect = { ...cmd("connect", 0), config, credentials };
  const scenario = { ...connect, provider: "scenario", config: { project: "demo-project-beta" } };
  const initial = await run();
  assert.deepEqual(
    initial.map((x) => [x.name, x.mode, x.state, x.revision, x.capabilities]),
    [
      ["Higgsfield", "simulation", "disconnected", 0, ["local_probe"]],
      ["Scenario", "simulation", "disconnected", 0, ["local_probe"]],
    ],
  );
  for (const body of [
    null,
    [],
    {},
    { ...connect, mode: "paid" },
    { ...connect, provider: "custom" },
    { ...connect, actorId: reader },
    { ...connect, revision: -1 },
    { ...connect, action: "render" },
    { ...connect, config: { ...config, url: "https://example.test" } },
    { ...connect, config: scenario.config },
    { ...connect, credentials: { ...credentials, secret: "actual-secret-not-allowed" } },
    { ...connect, credentials: { ...credentials, email: "a@example.test" } },
    { ...cmd("rotate", 1), credentials, config },
    { ...cmd("probe", 1), credentials },
  ])
    await assert.rejects(run(body), { code: "INVALID_INTEGRATION" });
  for (const bad of [
    () => run(undefined, "b", reader),
    () => run(connect, "a", reader),
    () => run(connect, "a", admin, "b"),
    () => run(connect, "a", admin, "a", colleague),
  ])
    await assert.rejects(bad(), { code: "ACCESS_DENIED" });
  await assert.rejects(run(cmd("probe", 0)), { code: "CONNECTION_STATE" });
  const twins = await Promise.allSettled([run(connect), run(connect)]);
  assert.equal(twins.filter((result) => result.status === "fulfilled").length, 1);
  await assert.rejects(run(connect), { code: "VERSION_CONFLICT" });
  await assert.rejects(run({ ...connect, revision: 1 }), { code: "CONNECTION_STATE" });
  await assert.rejects(run(cmd("resume", 1)), { code: "CONNECTION_STATE" });
  const [linked, second] = await run(scenario);
  assert.equal(linked.ownerId, admin);
  assert.equal(linked.target, "••••alfa");
  assert.equal(second.target, "••••beta");
  assert.equal(second.state, "ready");
  assert.deepEqual(await run(undefined, "b"), initial);
  const a = workspaceCrypto(root, "a");
  async function stored() {
    return (
      await db.query<{ binding_id: string; config_enc: Uint8Array; credentials_enc: Uint8Array }>(
        "SELECT * FROM crm.integration WHERE workspace_id='a' AND provider='higgsfield'",
      )
    ).rows[0];
  }
  const first = await stored();
  assert.ok(!Buffer.from(first.config_enc).includes(config.account));
  assert.ok(!Buffer.from(first.credentials_enc).includes(credentials.secret));
  assert.deepEqual(
    JSON.parse(a.open(first.binding_id, "integration.higgsfield.credentials.1", first.credentials_enc)),
    credentials,
  );
  assert.throws(() =>
    workspaceCrypto(root, "b").open(
      first.binding_id,
      "integration.higgsfield.credentials.1",
      first.credentials_enc,
    ),
  );
  assert.throws(() =>
    a.open(first.binding_id, "integration.scenario.credentials.1", first.credentials_enc),
  );
  const [checked] = await run(cmd("probe", 1), "a", colleague);
  assert.equal(checked.ownerId, admin);
  assert.equal(checked.health, "verified");
  assert.equal(checked.history[0].actorId, colleague);
  assert.ok(checked.testedAt);
  await assert.rejects(run(cmd("probe", 2)), { code: "PROBE_THROTTLED" });
  assert.equal((await run(cmd("pause", 2)))[0].state, "paused");
  await assert.rejects(run(cmd("probe", 3)), { code: "CONNECTION_STATE" });
  await assert.rejects(run(cmd("pause", 3)), { code: "CONNECTION_STATE" });
  const replacement = { keyId: "demo-rotated", secret: "demo-abcdefghijklmnop" };
  const [rotated] = await run({ ...cmd("rotate", 3), credentials: replacement });
  assert.equal(rotated.state, "paused");
  assert.equal(rotated.health, "unchecked");
  assert.equal(rotated.testedAt, null);
  const rotatedRow = await stored();
  assert.deepEqual(rotatedRow.config_enc, first.config_enc);
  assert.notDeepEqual(rotatedRow.credentials_enc, first.credentials_enc);
  assert.deepEqual(
    JSON.parse(
      a.open(first.binding_id, "integration.higgsfield.credentials.4", rotatedRow.credentials_enc),
    ),
    replacement,
  );
  assert.equal((await run(cmd("resume", 4)))[0].state, "ready");
  await db.query("UPDATE crm.integration SET credentials_enc=$1 WHERE provider='higgsfield'", [
    first.credentials_enc,
  ]);
  const [bad] = await run(cmd("probe", 5));
  assert.equal(bad.health, "failed");
  assert.equal(bad.history[0].health, "failed");
  const [off] = await run(cmd("disconnect", 6));
  assert.equal(off.state, "disconnected");
  assert.equal(off.target, null);
  assert.equal(off.ownerId, null);
  assert.equal((await stored()).credentials_enc, null);
  assert.equal((await stored()).config_enc, null);
  await assert.rejects(run(connect), { code: "VERSION_CONFLICT" });
  await run({ ...connect, revision: 7 }, "a", colleague);
  assert.notEqual((await stored()).binding_id, first.binding_id);
  const [back] = await run(cmd("probe", 8));
  assert.equal(back.ownerId, colleague);
  assert.equal(back.health, "verified");
  assert.deepEqual(
    back.history.map((e) => e.action),
    ["probe", "connect", "disconnect", "probe", "resume", "rotate", "pause", "probe", "connect"],
  );
  await run(cmd("pause", 9));
  assert.equal((await run(cmd("resume", 10)))[0].history.length, 10);
  assert.equal((await run({ ...cmd("probe", 1), provider: "scenario" }))[1].health, "verified");
  const events = await db.query("SELECT * FROM crm.integration_event");
  assert.equal(events.rows.length, 13);
  const publicData = JSON.stringify([await run(), events.rows]);
  for (const value of [
    credentials.keyId,
    credentials.secret,
    config.account,
    scenario.config.project,
    replacement.secret,
    "_enc",
    "binding_id",
  ])
    assert.equal(publicData.includes(value), false);

  // The unprivileged database role must enforce both dimensions even without DAL filtering.
  async function asRole(sql: string, workspace: string, actor: string) {
    return db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE app_user");
      await tx.query("SELECT set_config('app.actor_id',$1,true),set_config('app.tenant_id',$2,true)", [
        actor,
        workspace,
      ]);
      return tx.query(sql);
    });
  }
  for (const table of ["integration", "integration_event"]) {
    const sql = "SELECT * FROM crm." + table;
    assert.deepEqual((await asRole(sql, "a", reader)).rows, []);
    assert.deepEqual((await asRole(sql, "b", admin)).rows, []);
    assert.ok((await asRole(sql, "a", admin)).rows.length);
    await assert.rejects(asRole("DELETE FROM crm." + table, "a", admin), { code: "42501" });
  }
  await assert.rejects(asRole("UPDATE crm.integration_event SET health='failed'", "a", admin), {
    code: "42501",
  });
  await assert.rejects(asRole("UPDATE crm.integration SET workspace_id='b'", "a", admin), {
    code: "42501",
  });
  await assert.rejects(
    asRole(
      `INSERT INTO crm.integration_event VALUES ('a','scenario',3,'${reader}','rotate','unchecked',now())`,
      "a",
      admin,
    ),
    { code: "42501" },
  );
});
