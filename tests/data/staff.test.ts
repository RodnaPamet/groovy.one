import { sessionHeaders } from "./session-headers";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { POST, runtime, dynamic } from "../../src/app/api/staff/route";
import { demoStore, inWorkspace } from "../../src/server/store";
import { principal } from "../../src/server/identity";
import { newToken } from "../../src/server/credentials";
import type { StaffRoster, Session } from "../../src/server/types";
import { registerOwner } from "./owner";

test("agency assignments have independent scope, expiry and provenance", async (t) => {
  assert.equal(runtime, "nodejs");
  assert.equal(dynamic, "force-dynamic");
  const dir = await mkdtemp(join(tmpdir(), "groovy-staff-"));
  const origin = "http://127.0.0.1:3000";
  process.env.GROOVY_DATA_DIR = dir;
  process.env.GROOVY_DEMO_ORIGIN = origin;
  delete process.env.GROOVY_MASTER_KEY_FILE;
  const store = await demoStore();
  t.after(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const owner = await registerOwner(store, dir);
  const fixture = (sql: string, args: unknown[] = []) =>
    store.db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE NONE");
      return (await tx.query(sql, args)).rows;
    });
  const run = (body: object, token = owner) =>
    store.staff(token, { agencyId: "primary", ...body });
  const list = (token = owner) => run({ action: "list" }, token);
  const http = (token: string, body: object, query = "") =>
    POST(
      new Request(origin + "/api/staff" + query, {
        method: "POST",
        headers: {
          origin,
          ...sessionHeaders("groovy_session=" + token),
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );
  const profile = async (token: string) =>
    (await store.session(token)).data as Session;
  const email = "staff@example.test";
  const studio = { workspaceId: "studio", role: "editor" };
  const harbor = { workspaceId: "harbor", role: "viewer" };
  const assignments = [studio, harbor];
  const add = { action: "add", email, assignments };
  const invite = (code: string) =>
    store.session("", { action: "prepare", code });
  const accept = (code: string, who = email) =>
    store.session("", {
      action: "register",
      email: who,
      password: newToken(),
      code,
    });
  const denied = { code: "ACCESS_DENIED" };
  const stale = { code: "STALE_ASSIGNMENT" };
  const invalid = { code: "INVALID_CODE" };
  const other = await store.provision(owner, {
    action: "agency",
    agencyName: "Elsewhere",
    clientName: "Third",
    requestId: randomUUID(),
  });
  await t.test(
    "authorization and composite client scopes precede enrollment",
    async () => {
      assert.equal((await http("", add)).status, 401);
      assert.equal((await http(owner, add, "?workspace=studio")).status, 400);
      await assert.rejects(
        run({ action: "list", agencyId: randomUUID() }),
        denied,
      );
      assert.deepEqual(
        (await list()).clients.map((c) => c.id),
        ["studio", "harbor"],
      );
      for (const body of [
        { ...add, userId: randomUUID() },
        { ...add, email: "invalid" },
        ...[
          [],
          [studio, studio],
          [{ ...studio, role: "admin" }],
          [{ ...studio, workspaceId: other.workspaceId }],
        ].map((assignments) => ({ ...add, assignments })),
      ])
        await assert.rejects(run(body), { code: "INVALID_INPUT" });
      await assert.rejects(run({ ...add, email: "owner@example.test" }), {
        code: "INELIGIBLE_ACCOUNT",
      });
      assert.deepEqual((await list()).staff, []);
    },
  );
  await t.test(
    "scoped assignment tables force RLS and the CRM role cannot read the directory",
    async () => {
      const inventory =
        await fixture(`SELECT relname FROM pg_class WHERE relnamespace='iam'::regnamespace
     AND relname IN ('assignment','assignment_event') AND relrowsecurity AND relforcerowsecurity
     AND NOT has_table_privilege('app_user',oid,'SELECT,INSERT,UPDATE,DELETE') ORDER BY relname`);
      assert.deepEqual(inventory, [
        { relname: "assignment" },
        { relname: "assignment_event" },
      ]);
      await assert.rejects(
        store.db.transaction(async (tx) => {
          await principal(tx, owner);
          await tx.exec("UPDATE iam.agency SET staff_enabled=false");
        }),
        { code: "42501" },
      );
    },
  );
  const response = await http(owner, { ...add, agencyId: "primary" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const first = (await response.json()) as StaffRoster;
  const { id } = first.staff[0];
  const change = (revision: number, action = "save") => ({
    action,
    id,
    revision,
    ...(action === "save" ? { assignments } : {}),
  });
  assert.ok(first.code);
  assert.deepEqual((await invite(first.code)).data, { email, secret: null });
  await assert.rejects(run({ ...add, email: email.toUpperCase() }), {
    code: "ALREADY_STAFF",
  });
  await assert.rejects(
    run({
      ...change(1),
      agencyId: other.agencyId,
      assignments: [{ ...studio, workspaceId: other.workspaceId }],
    }),
    stale,
  );
  await assert.rejects(accept(first.code, "other@example.test"), invalid);
  await fixture(
    "UPDATE iam.staff SET expires_at=now()-interval '1 minute' WHERE id=$1",
    [id],
  );
  assert.equal((await list()).staff[0].status, "expired");
  await assert.rejects(accept(first.code), invalid);
  const pending = await run(change(1));
  await run(change(2, "revoke"));
  await assert.rejects(invite(pending.code!), invalid);
  await assert.rejects(run(change(3, "revoke")), stale);
  const restored = await run(change(3));
  assert.notEqual(restored.code, pending.code);
  const { token } = await accept(restored.code!);
  assert.ok(token);
  await assert.rejects(accept(restored.code!), invalid);
  await assert.rejects(run(change(4)), stale);
  assert.equal((await list()).code, undefined);
  const user = await profile(token);
  const roles = async () =>
    (await profile(token)).workspaces.map((w) => [w.id, w.role]);
  await t.test(
    "only explicit roles reach the session and database, never admin functions",
    async () => {
      assert.deepEqual(user.agencies, []);
      const eligible = async (workspace: string) =>
        (
          (await store.manage(owner, workspace, "forms", {
            action: "inbox",
          })) as { settings: { people: Record<string, string> } }
        ).settings.people;
      assert.equal((await eligible("studio"))[user.id], email);
      assert.equal((await eligible("harbor"))[user.id], undefined);
      assert.deepEqual(await roles(), [
        ["studio", "editor"],
        ["harbor", "viewer"],
      ]);
      await assert.rejects(list(token), denied);
      await assert.rejects(store.manage(token, "studio", "team"), denied);
      await assert.rejects(
        store.manage(token, "studio", "integrations"),
        denied,
      );
      await assert.rejects(
        store.execute(token, other.workspaceId, "GET"),
        denied,
      );
      await store.execute(token, "studio", "POST", { name: "Synthetic" });
      await assert.rejects(
        store.execute(token, "harbor", "POST", { name: "Denied" }),
        denied,
      );
      await inWorkspace(store.db, token, "harbor", async (tx) => {
        assert.equal(
          (await tx.query("UPDATE crm.contact SET version=version+1"))
            .affectedRows,
          0,
        );
        assert.equal(
          (await tx.query("SELECT DISTINCT workspace_id FROM crm.contact")).rows
            .length,
          1,
        );
        await tx.query("SELECT set_config('app.tenant_id',$1,true)", [
          other.workspaceId,
        ]);
        assert.deepEqual(
          (await tx.query("SELECT * FROM crm.workspace")).rows,
          [],
        );
      });
      await assert.rejects(
        store.db.transaction(async (tx) => {
          await principal(tx, token);
          await tx.query(
            "INSERT INTO iam.assignment VALUES ('primary',$1,'studio','viewer')",
            [id],
          );
        }),
        { code: "42501" },
      );
      await assert.rejects(
        fixture(
          "INSERT INTO iam.assignment VALUES ('primary',$1,$2,'viewer')",
          [id, other.workspaceId],
        ),
        { code: "23503" },
      );
      await assert.rejects(store.db.query("SELECT * FROM iam.staff"), {
        code: "42501",
      });
      const team = await store.manage(owner, "studio", "team");
      assert.deepEqual((team as { assigned: unknown[] }).assigned, [
        { email, role: "editor", id },
      ]);
    },
  );
  await t.test(
    "revoking either source preserves the other and a stale writer cannot undo revocation",
    async () => {
      const invite = (await store.manage(owner, "studio", "team", {
        action: "invite",
        email,
        role: "viewer",
      })) as { members: { id: string; email: string }[] };
      const member = invite.members.find((x) => x.email === email)!;
      assert.deepEqual((await list()).staff[0].direct, [
        { workspaceId: "studio", role: "viewer" },
      ]);
      assert.deepEqual(await roles(), [
        ["studio", "editor"],
        ["harbor", "viewer"],
      ]);
      await store.manage(owner, "studio", "team", {
        action: "revoke",
        id: member.id,
      });
      assert.deepEqual(await roles(), [
        ["studio", "editor"],
        ["harbor", "viewer"],
      ]);
      await store.manage(owner, "studio", "team", {
        action: "restore",
        id: member.id,
      });
      await run(change(5, "revoke"));
      await assert.rejects(run(change(5)), stale);
      // Exercise raw read and write policies with the prior session even
      // when the application would have already refused the old workspace.
      await inWorkspace(store.db, token, "studio", async (tx) => {
        assert.equal(
          (await tx.query("UPDATE crm.contact SET version=version+1"))
            .affectedRows,
          0,
        );
        await tx.query("SELECT set_config('app.tenant_id','harbor',true)");
        assert.deepEqual(
          (await tx.query("SELECT * FROM crm.contact")).rows,
          [],
        );
      });
      assert.deepEqual(await roles(), [["studio", "viewer"]]);
      await assert.rejects(
        store.execute(token, "studio", "POST", { name: "Rejected" }),
        denied,
      );
      await assert.rejects(store.execute(token, "harbor", "GET"), denied);
      assert.equal((await run(change(6))).code, undefined);
      const saved = await run({ ...change(7), assignments: [harbor] });
      assert.deepEqual(saved.staff[0].assignments, [harbor]);
      assert.deepEqual(await roles(), [
        ["studio", "viewer"],
        ["harbor", "viewer"],
      ]);
    },
  );
  await t.test(
    "auditing and assignment replacement commit together",
    async () => {
      await fixture(
        "ALTER TABLE iam.assignment_event ADD CONSTRAINT stop_event CHECK (workspace_id <> 'studio') NOT VALID",
      );
      await assert.rejects(run(change(8)), { code: "23514" });
      await fixture(
        "ALTER TABLE iam.assignment_event DROP CONSTRAINT stop_event",
      );
      assert.deepEqual((await list()).staff[0].assignments, [harbor]);
      await run(change(8));
      const events = await fixture(
        "SELECT * FROM iam.assignment_event e JOIN iam.audit a USING(request_id,actor_id) WHERE e.staff_id=$1 AND e.revision=9",
        [id],
      );
      assert.equal(events.length, 2);
      const serialized = JSON.stringify([
        ...events,
        ...(await fixture("SELECT * FROM iam.staff")),
      ]);
      for (const value of [email, token, first.code!, restored.code!])
        assert.ok(!serialized.includes(value));
    },
  );
  await t.test(
    "plan changes never grant access, and disabled identities fail closed",
    async () => {
      await fixture("UPDATE iam.account SET disabled=true WHERE id=$1", [
        user.id,
      ]);
      await assert.rejects(profile(token), { code: "UNAUTHENTICATED" });
      await assert.rejects(run(change(9)), { code: "INELIGIBLE_ACCOUNT" });
      await fixture("UPDATE iam.account SET disabled=false WHERE id=$1", [
        user.id,
      ]);
      const pending = await run({ ...add, email: "pending@example.test" });
      await fixture(
        "UPDATE iam.agency SET staff_enabled=false WHERE id='primary'",
      );
      await assert.rejects(list(), denied);
      assert.deepEqual(await roles(), [["studio", "viewer"]]);
      await fixture(
        "UPDATE iam.agency SET staff_enabled=true WHERE id='primary'",
      );
      await assert.rejects(invite(pending.code!), invalid);
      assert.deepEqual(await roles(), [["studio", "viewer"]]);
      assert.ok(
        (await list()).staff.every(
          (m) => m.status === "revoked" && !m.assignments.length,
        ),
      );
      await run({ ...change(10), assignments: [harbor] });
      assert.deepEqual(await roles(), [
        ["studio", "viewer"],
        ["harbor", "viewer"],
      ]);
      const existing = await run({
        ...add,
        agencyId: other.agencyId,
        assignments: [{ ...studio, workspaceId: other.workspaceId }],
      });
      assert.equal(existing.code, undefined);
      assert.equal(existing.staff[0].status, "active");
      await fixture("UPDATE iam.account SET email_index=$1 WHERE id=$2", [
        randomBytes(32),
        user.id,
      ]);
      await assert.rejects(run(change(11)), { code: "INELIGIBLE_ACCOUNT" });
      await run(change(11, "revoke"));
      assert.deepEqual(await roles(), [
        ["studio", "viewer"],
        [other.workspaceId, "editor"],
      ]);
    },
  );
});
