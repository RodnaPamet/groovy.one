import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  boundedProbe,
  canRun,
  providerRegistry,
  resolveProvider,
  type LocalTransport,
} from "../../src/server/providers";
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

  await db.exec(await readFile("db/010-integration-probes.sql", "utf8"));
  await db.exec(await readFile("db/011-runway.sql", "utf8"));
  function run(
    body?: unknown,
    tenant = "a",
    actor = admin,
    workspace = tenant,
    claimedActor = actor,
    transport?: LocalTransport,
  ) {
    return integrations(
      (_action, use) =>
        db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE app_user");
          await tx.query(
            `SELECT set_config('app.actor_id',$1,true),set_config('app.tenant_id',$2,true)`,
            [actor, tenant],
          );
          return use(tx, claimedActor, workspaceCrypto(root, workspace));
        }),
      workspace,
      body,
      transport,
    );
  }
  const credentials = {
    keyId: "demo-auth-a",
    secret: "demo-abcdefghijklmnopqrstuvwxyz",
  };
  const config = { account: "demo-account-alfa" };
  const cmd = (action: string, revision: number) => ({
    provider: "higgsfield",
    action,
    revision,
  });
  const connect = { ...cmd("connect", 0), config, credentials };
  const scenario = {
    ...connect,
    provider: "scenario",
    config: { project: "demo-project-beta" },
  };
  const runway = {
    ...connect,
    provider: "runway",
    config: { organization: "demo-private-9812" },
    credentials: { apiKey: "demo-private-runway-key" },
  };
  const initial = await run();
  assert.deepEqual(
    initial.map((x) => [x.name, x.mode, x.state, x.revision, x.capabilities]),
    [
      ["Higgsfield", "simulation", "disconnected", 0, ["local_probe"]],
      ["Scenario", "simulation", "disconnected", 0, ["local_probe"]],
      ["Runway", "simulation", "disconnected", 0, ["local_probe"]],
    ],
  );
  for (const body of [
    null,
    [],
    {},
    { ...runway, credentials },
    { ...runway, credentials: null },
    { ...runway, credentials: { apiKey: "real-key" } },
    { ...runway, config: scenario.config },
    { ...connect, credentials: runway.credentials },
    { ...connect, mode: "paid" },
    { ...connect, provider: "custom" },
    { ...connect, actorId: reader },
    { ...connect, revision: -1 },
    { ...connect, action: "render" },
    { ...connect, config: { ...config, url: "https://example.test" } },
    { ...connect, config: scenario.config },
    {
      ...connect,
      credentials: { ...credentials, secret: "actual-secret-not-allowed" },
    },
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
  assert.equal(
    twins.filter((result) => result.status === "fulfilled").length,
    1,
  );
  await assert.rejects(run(connect), { code: "VERSION_CONFLICT" });
  await assert.rejects(run({ ...connect, revision: 1 }), {
    code: "CONNECTION_STATE",
  });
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
      await db.query<{
        binding_id: string;
        config_enc: Uint8Array;
        credentials_enc: Uint8Array;
      }>(
        "SELECT * FROM crm.integration WHERE workspace_id='a' AND provider='higgsfield'",
      )
    ).rows[0];
  }
  const first = await stored();
  assert.ok(!Buffer.from(first.config_enc).includes(config.account));
  assert.ok(!Buffer.from(first.credentials_enc).includes(credentials.secret));
  assert.deepEqual(
    JSON.parse(
      a.open(
        first.binding_id,
        "integration.higgsfield.credentials.1",
        first.credentials_enc,
      ),
    ),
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
    a.open(
      first.binding_id,
      "integration.scenario.credentials.1",
      first.credentials_enc,
    ),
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
  const replacement = {
    keyId: "demo-rotated",
    secret: "demo-abcdefghijklmnop",
  };
  const [rotated] = await run({
    ...cmd("rotate", 3),
    credentials: replacement,
  });
  assert.equal(rotated.state, "paused");
  assert.equal(rotated.health, "unchecked");
  assert.equal(rotated.testedAt, null);
  const rotatedRow = await stored();
  assert.deepEqual(rotatedRow.config_enc, first.config_enc);
  assert.notDeepEqual(rotatedRow.credentials_enc, first.credentials_enc);
  assert.deepEqual(
    JSON.parse(
      a.open(
        first.binding_id,
        "integration.higgsfield.credentials.4",
        rotatedRow.credentials_enc,
      ),
    ),
    replacement,
  );
  assert.equal((await run(cmd("resume", 4)))[0].state, "ready");
  await db.query(
    "UPDATE crm.integration SET credentials_enc=$1 WHERE provider='higgsfield'",
    [first.credentials_enc],
  );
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
    [
      "probe",
      "connect",
      "disconnect",
      "probe",
      "resume",
      "rotate",
      "pause",
      "probe",
      "connect",
    ],
  );
  await run(cmd("pause", 9));
  assert.equal((await run(cmd("resume", 10)))[0].history.length, 10);
  assert.equal(
    (await run({ ...cmd("probe", 1), provider: "scenario" }))[1].health,
    "verified",
  );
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
      await tx.query(
        "SELECT set_config('app.actor_id',$1,true),set_config('app.tenant_id',$2,true)",
        [actor, workspace],
      );
      return tx.query(sql);
    });
  }
  for (const table of [
    "integration",
    "integration_event",
    "integration_probe",
  ]) {
    const sql = "SELECT * FROM crm." + table;
    assert.deepEqual((await asRole(sql, "a", reader)).rows, []);
    assert.deepEqual((await asRole(sql, "b", admin)).rows, []);
    assert.ok((await asRole(sql, "a", admin)).rows.length);
    await assert.rejects(asRole("DELETE FROM crm." + table, "a", admin), {
      code: "42501",
    });
  }
  await assert.rejects(
    asRole("UPDATE crm.integration_event SET health='failed'", "a", admin),
    {
      code: "42501",
    },
  );
  await assert.rejects(
    asRole("UPDATE crm.integration SET workspace_id='b'", "a", admin),
    {
      code: "42501",
    },
  );
  await assert.rejects(
    asRole(
      `INSERT INTO crm.integration_event VALUES ('a','scenario',3,'${reader}','rotate','unchecked',now())`,
      "a",
      admin,
    ),
    { code: "42501" },
  );
  await assert.rejects(
    asRole(
      `INSERT INTO crm.integration_event(workspace_id,provider,revision,actor_id,action,health)
       VALUES ('a','scenario',3,'${admin}','probe','verified')`,
      "a",
      admin,
    ),
    { code: "42501" },
  );
  await t.test(
    "a project change invalidates pending checks and cannot reset the rolling budget",
    async () => {
      const change = (action: string, revision: number, project?: string) => ({
        provider: "scenario",
        action,
        revision,
        ...(project && { config: { project } }),
      });
      const check = (revision: number, transport?: LocalTransport) =>
        run(change("probe", revision), "b", admin, "b", admin, transport);
      await run(change("connect", 0, "demo-project-alfa"), "b");
      const storedId = async () =>
        (
          await db.query<{ binding_id: string }>(
            "SELECT binding_id FROM crm.integration WHERE workspace_id='b' AND provider='scenario'",
          )
        ).rows[0].binding_id;
      const firstId = await storedId();
      let entered!: () => void;
      const dispatched = new Promise<void>((resolve) => {
        entered = resolve;
      });
      let release!: () => void;
      const blocked = new Promise<void>((resolve) => {
        release = resolve;
      });
      const pending = check(1, async (input) => {
        entered();
        await blocked;
        return {
          status: 200,
          body: Buffer.from(
            JSON.stringify({ provider: input.provider, ok: true }),
          ),
        };
      });
      await dispatched;
      await assert.rejects(check(1), { code: "PROBE_THROTTLED" });
      const changed = (
        await run(change("reauthorize", 1, "demo-offline-5030"), "b", colleague)
      )[1];
      assert.notEqual(await storedId(), firstId);
      assert.equal(changed.ownerId, colleague);
      assert.equal(changed.target, "••••5030");
      release();
      await assert.rejects(pending, { code: "STALE_CHECK" });
      const failed = (await check(2))[1];
      assert.equal(failed.health, "failed");
      assert.equal(failed.history[0].failure, "unavailable");
      assert.ok(failed.history[0].elapsedMs! >= 0);
      assert.ok(failed.history[0].checkId);
      assert.deepEqual(
        failed.history.map((h) => h.action),
        ["probe", "reauthorize", "connect"],
      );
      await run(change("pause", 3), "b");
      const paused = (
        await run(change("reauthorize", 4, "demo-project-beta"), "b")
      )[1];
      assert.equal(paused.state, "paused");
      assert.equal(paused.health, "unchecked");
      await run(change("resume", 5), "b");
      for (const rev of [6, 8, 10]) {
        assert.equal((await check(rev))[1].health, "verified");
        await run(change("rotate", rev + 1), "b");
      }
      await assert.rejects(check(12), { code: "PROBE_THROTTLED" });
      await run({ ...connect, revision: 0 }, "b");
      assert.equal((await run(cmd("probe", 1), "b"))[0].health, "verified");
      assert.equal((await run(undefined, "a"))[1].revision, 2);
      await db.exec(
        "UPDATE crm.integration_probe SET started_at=started_at-interval '2 minutes' WHERE workspace_id='b' AND provider='scenario'",
      );
      await assert.rejects(
        check(12, async () => {
          await db.exec(
            "UPDATE crm.integration_probe SET started_at=started_at-interval '16 seconds' WHERE workspace_id='b' AND revision=12",
          );
          return {
            status: 200,
            body: Buffer.from('{"provider":"scenario","ok":true}'),
          };
        }),
        { code: "STALE_CHECK" },
      );
      const outage = await check(12, async () => {
        throw Error("do-not-log-this-provider-message");
      });
      assert.equal(outage[1].history[0].failure, "unavailable");
      assert.ok(!JSON.stringify(outage).includes("do-not-log"));
      assert.ok(
        !JSON.stringify(
          (await db.query("SELECT * FROM crm.integration_event")).rows,
        ).includes("do-not-log"),
      );
    },
  );

  await t.test(
    "Runway binds a single encrypted key to one workspace and organization",
    async () => {
      const [, , linked] = await run(runway);
      assert.equal(linked.target, "••••9812");
      assert.equal((await run(undefined, "b"))[2].revision, 0);
      const command = (action: string, revision: number) => ({
        action,
        revision,
        provider: "runway",
      });
      const checked = (await run(command("probe", 1)))[2];
      assert.equal(checked.health, "verified");
      const {
        rows: [stored],
      } = await db.query<{
        credentials_enc: Uint8Array;
        config_enc: Uint8Array;
      }>(
        "SELECT credentials_enc, config_enc FROM crm.integration WHERE provider='runway'",
      );
      for (const ciphertext of [stored.credentials_enc, stored.config_enc])
        assert.ok(!Buffer.from(ciphertext).includes("demo-private"));
      assert.ok(!JSON.stringify(checked).includes("demo-private"));
      await assert.rejects(run({ ...command("rotate", 2), credentials }), {
        code: "INVALID_INTEGRATION",
      });
      assert.equal((await run(command("rotate", 2)))[2].health, "unchecked");
      assert.equal((await run(command("probe", 3)))[2].health, "verified");
      await run({
        ...command("reauthorize", 4),
        config: { organization: "demo-offline-5030" },
      });
      assert.equal(
        (await run(command("probe", 5)))[2].history[0].failure,
        "unavailable",
      );
      assert.equal((await run(command("disconnect", 6)))[2].target, null);
    },
  );
});

test("the registry rejects duplicates and keeps outbound permissions separate", () => {
  const entry = resolveProvider("scenario");
  assert.throws(() => providerRegistry([entry, entry]), /Duplicate/);
  assert.throws(() => providerRegistry([])("scenario"), /Unknown/);
  for (const id of ["scenario", "higgsfield", "runway"] as const) {
    assert.equal(canRun(id, "local_probe"), true);
    for (const action of ["sync", "send", "paid_render"] as const)
      assert.equal(canRun(id, action), false);
  }
});

test("bounded checks limit time, reject bad replies and expose only safe failure categories", async () => {
  const input = { provider: "scenario", offline: false } as const;
  const check = (status: number, body: string) =>
    boundedProbe(input, async () => ({ status, body: Buffer.from(body) }));
  for (const [status, reason] of [
    [401, "invalid_credentials"],
    [402, "balance"],
    [403, "access_denied"],
    [429, "rate_limited"],
    [500, "unavailable"],
  ] as const)
    assert.equal(await check(status, "should-not-escape"), reason);
  for (const body of [
    "x".repeat(1025),
    JSON.stringify({ provider: "higgsfield", ok: true }),
    JSON.stringify({ ...input, ok: true, secret: "redact-me" }),
  ])
    assert.equal(await check(200, body), "bad_response");
  assert.equal(await check(200, "broken"), "unavailable");
  assert.equal(
    await boundedProbe(input, async () => {
      throw Error("secret-transport-error");
    }),
    "unavailable",
  );
  let aborted = false;
  assert.equal(
    await boundedProbe(
      input,
      (_input, signal) =>
        new Promise(() => {
          signal.addEventListener("abort", () => {
            aborted = true;
          });
        }),
    ),
    "timeout",
  );
  assert.equal(aborted, true);
});
