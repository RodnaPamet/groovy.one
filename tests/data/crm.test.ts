import { sessionHeaders } from "./session-headers";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { registerOwner } from "./owner";
import { digest, newToken } from "../../src/server/credentials";
import { handleCrm } from "../../src/server/http";
import { workspaceCrypto } from "../../src/server/protection";
import { inWorkspace, openStore } from "../../src/server/store";
import { validateContact } from "../../src/server/validation";

// Never use an operator's configured root key for a disposable test database.
delete process.env.GROOVY_MASTER_KEY_FILE;

test("field envelopes reject the wrong client, key, record, field, version and modified data", () => {
  const root = randomBytes(32);
  const a = workspaceCrypto(root, "studio");
  const b = workspaceCrypto(root, "harbor");
  assert.throws(() => workspaceCrypto(Buffer.alloc(31), "studio"));
  assert.throws(() => workspaceCrypto(root, ""));
  assert.throws(() => a.seal("", "contact.notes", "private"));
  assert.throws(() => a.seal("1", "", "private"));
  const text = "Private sales conversation";
  const encrypted = a.seal("1", "contact.notes", text);
  assert.equal(encrypted.includes(text), false);
  assert.equal(a.open("1", "contact.notes", encrypted), text);
  assert.notDeepEqual(encrypted, a.seal("1", "contact.notes", text));
  assert.throws(() => b.open("1", "contact.notes", encrypted));
  assert.throws(() => workspaceCrypto(randomBytes(32), "studio").open("1", "contact.notes", encrypted));
  assert.throws(() => a.open("2", "contact.notes", encrypted));
  assert.throws(() => a.open("1", "contact.email", encrypted));
  assert.throws(() => a.open("1", "contact.notes", encrypted.subarray(0, 27)));
  for (const pos of [0, 1, 13, 30]) {
    const modified = Buffer.from(encrypted);
    modified[pos] ^= 1;
    assert.throws(() => a.open("1", "contact.notes", modified));
  }
  assert.equal(a.emailIndex(""), null);
  assert.deepEqual(a.emailIndex(" EXAMPLE@test.com "), a.emailIndex("example@test.com"));
  assert.notDeepEqual(a.emailIndex("example@test.com"), b.emailIndex("example@test.com"));
});

test("strict input allowlists and optimistic edit preconditions", () => {
  for (const input of [
    null, [], {}, { name: " " }, { name: "Sam", email: "broken" },
    { name: "Sam", phone: 999 }, { name: "Pat", value: -1 }, { name: "Pat", value: 45.123 },
    { name: "Pat", value: null }, { name: "Pat", stageId: "unknown" },
    { name: "Sam", notes: "x".repeat(4001) }, { name: "Sam", workspaceId: "harbor" },
    { name: "Sam", id: randomUUID() }, { name: "Sam", version: 1 },
    { name: "Pat", value: 1_000_000_000 }, { name: "Pat", value: Infinity },
    { name: "Pat", phone: "0123\0" }, { name: "Pat", value: "12.34" },
  ]) assert.throws(() => validateContact(input, false), { code: "INVALID_INPUT" });
  for (const input of [
    { id: randomUUID(), name: "Sam" }, { id: "x", version: 1, name: "Sam" },
    { id: randomUUID(), version: 1 }, { id: randomUUID(), version: 0, name: "Sam" },
    { id: randomUUID(), version: 1, name: "   " }, { id: randomUUID(), version: 1.1, name: "Sam" },
    { id: randomUUID(), version: 1, workspaceId: "studio" },
  ]) assert.throws(() => validateContact(input, true), { code: "INVALID_INPUT" });
});

test("a truncated master key stops startup without replacing the key or creating a cluster", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "groovy-key-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const key = randomBytes(31);
  await writeFile(join(dir, "master.key"), key);
  await assert.rejects(openStore(dir), /Invalid demo master.key/);
  assert.deepEqual(await readFile(join(dir, "master.key")), key);
  await assert.rejects(stat(join(dir, "pgdata")), { code: "ENOENT" });
});

test("local CRM persists edits, enforces RLS and rejects duplicate or stale writes", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "groovy-crm-"));
  let store = await openStore(dir);
  t.after(async () => {
    if (!store.db.closed) await store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const token = await registerOwner(store, dir);
  const a = await store.execute(token, "studio", "GET");
  const b = await store.execute(token, "harbor", "GET");
  assert.equal(a.contacts.length, 20);
  assert.equal(b.contacts.length, 18);
  assert.equal(a.stages.length, 6);
  assert.deepEqual(a.stages.filter((s) => !a.contacts.some((c) => c.opportunity.stageId === s.id)).map(s => s.id), ["lost"]);
  await assert.rejects(store.execute(token, "unknown", "GET"), { status: 403, code: "ACCESS_DENIED" });
  const tables = await store.db.query<{ relname: string }>(`
    SELECT relname FROM pg_class WHERE relnamespace='crm'::regnamespace
    AND relkind='r' AND relrowsecurity AND relforcerowsecurity`);
  assert.deepEqual(tables.rows.map((r) => r.relname).sort(),
    ["company", "contact", "disposition", "form_receipt", "hosted_form", "import_entry", "intake_window", "integration", "integration_event", "integration_probe", "lead_claim", "lead_route", "opportunity", "pipeline", "preference_event", "record_item", "runway_render", "stage", "stage_change", "workspace", "workspace_key"]);
  const query = (id: string, sql: string, params: unknown[] = []) =>
    inWorkspace(store.db, token, id, (tx) => tx.query(sql, params));
  const role = await query("studio", "SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname=current_user");
  assert.deepEqual(role.rows, [{ current_user: "app_user", rolsuper: false, rolbypassrls: false }]);
  for (const { relname } of tables.rows) {
    const sql = "SELECT DISTINCT workspace_id FROM crm." + relname;
    assert.deepEqual((await store.db.query(sql)).rows, []);
    const empty = relname === "intake_window" || relname === "lead_claim" || relname === "lead_route" || relname === "form_receipt" || relname === "hosted_form" || relname === "company" || relname === "disposition" || relname === "import_entry" || relname === "preference_event" || relname === "record_item" || relname === "integration" || relname === "integration_event" || relname === "integration_probe" || relname === "runway_render";
    for (const workspace_id of ["studio", "harbor"]) {
      assert.deepEqual((await query(workspace_id, sql)).rows, empty ? [] : [{ workspace_id }]);
    }
  }
  await t.test("the tenant setting alone or with a session but no actor cannot grant access", async () => {
    await store.db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE app_user");
      await tx.query("SELECT set_config('app.tenant_id', 'studio', true)");
      assert.deepEqual((await tx.query("SELECT * FROM crm.workspace")).rows, []);
      await tx.query("SELECT set_config('app.session_hash', $1, true)", [digest(token)]);
      assert.deepEqual((await tx.query("SELECT * FROM crm.contact")).rows, []);
    });
    await assert.rejects(query("studio", "SELECT * FROM iam.session"), { code: "42501" });
    for (const [setting, incorrect] of [
      ["app.actor_id", randomUUID()], ["app.session_hash", digest(newToken())],
    ]) {
      await inWorkspace(store.db, token, "studio", async (tx) => {
        assert.equal((await tx.query("SELECT id FROM crm.contact")).rows.length, a.contacts.length);
        await tx.query("SELECT set_config($1, $2, true)", [setting, incorrect]);
        assert.deepEqual((await tx.query("SELECT id FROM crm.contact")).rows, []);
        assert.equal((await tx.query("UPDATE crm.contact SET version=version+1")).affectedRows, 0);
      });
    }
  });

  await t.test("a client belonging to another agency stays hidden even after a valid workspace grant", async () => {
    // Bootstrap a foreign client in this temporary database only. It has a
    // real directory entry and CRM row, but no membership for our operator.
    await store.db.transaction(async (tx) => {
      await tx.exec(`
        SET LOCAL ROLE NONE;
        INSERT INTO iam.agency VALUES ('other', 'Other agency');
        INSERT INTO crm.workspace VALUES ('foreign', 'Foreign client');
        INSERT INTO iam.client VALUES ('foreign', 'other', 'Foreign client', 0);
        INSERT INTO crm.pipeline VALUES ('foreign','sales','Sales');
        INSERT INTO crm.stage VALUES ('foreign', 'new', 'New lead', 0);
      `);
    });
    const denied = { status: 403, code: "ACCESS_DENIED" };
    await assert.rejects(store.execute(token, "foreign", "GET"), denied);
    await assert.rejects(store.execute(token, "foreign", "POST", { name: "Blocked" }), denied);
    const portfolio = await store.execute(token, "studio", "GET");
    assert.deepEqual(portfolio.workspaces.map((w) => w.id).sort(), ["harbor", "studio"]);
    await inWorkspace(store.db, token, "studio", async (tx) => {
      assert.deepEqual((await tx.query("SELECT workspace_id FROM crm.workspace")).rows, [{ workspace_id: "studio" }]);
      await tx.query("SELECT set_config('app.tenant_id', 'foreign', true)");
      assert.deepEqual((await tx.query("SELECT * FROM crm.workspace")).rows, []);
      assert.deepEqual((await tx.query("SELECT * FROM crm.stage")).rows, []);
    });
    assert.equal((await store.db.query<{ current_user: string }>("SELECT current_user")).rows[0].current_user, "app_user");
  });

  await assert.rejects(query("studio", "UPDATE crm.contact SET workspace_id='harbor' WHERE id=$1",
    [a.contacts[0].id]), { code: "42501" });
  assert.deepEqual((await store.db.query("SELECT * FROM crm.contact")).rows, []);
  assert.equal((await query("harbor", "UPDATE crm.contact SET version=version+1 WHERE id=$1",
    [a.contacts[0].id])).affectedRows, 0);
  await assert.rejects(query("harbor",
    "INSERT INTO crm.stage_change (workspace_id,opportunity_id,version,to_stage) VALUES ('harbor',$1,1,'won')",
    [a.contacts[0].opportunity.id]), { code: "23503" });
  await assert.rejects(query("studio", "DELETE FROM crm.stage_change"), { code: "42501" });
  await assert.rejects(store.execute(token, "harbor", "PATCH", {
    id: a.contacts[0].id, version: 1, stageId: "won",
  }), { code: "CONTACT_NOT_FOUND" });

  const elena = { name: "Elena Price", email: "elena@example.test", notes: "Budget approved", value: 199.99 };
  const created = await store.execute(token, "studio", "POST", elena);
  const contact = created.contacts[0];
  assert.equal(contact.name, elena.name);
  assert.equal(contact.opportunity.value, elena.value);
  assert.equal(contact.opportunity.stageId, "new");
  const raw = await query("studio", "SELECT name_enc, notes_enc FROM crm.contact WHERE id=$1", [contact.id]);
  const privateFields = raw.rows[0] as { name_enc: Uint8Array; notes_enc: Uint8Array };
  assert.equal(Buffer.from(privateFields.name_enc).includes(elena.name), false);
  assert.equal(Buffer.from(privateFields.notes_enc).includes(elena.notes), false);
  await assert.rejects(store.execute(token, "studio", "POST", { ...elena, email: "  ELENA@EXAMPLE.TEST " }),
    { code: "DUPLICATE_EMAIL" });
  assert.equal((await store.execute(token, "harbor", "POST", elena)).contacts.length, 19);
  const edits = await Promise.allSettled(["qualified", "won"].map((stageId) =>
    store.execute(token, "studio", "PATCH", { id: contact.id, version: 1, stageId, company: "Arbor Gallery" })));
  assert.equal(edits.filter((e) => e.status === "fulfilled").length, 1);
  assert.equal(edits.filter((e) => e.status === "rejected" && e.reason.code === "VERSION_CONFLICT").length, 1);
  const edited = (await store.execute(token, "studio", "GET")).contacts[0];
  assert.equal(edited.version, 2);
  assert.equal(edited.company, "Arbor Gallery");
  assert.equal(edited.notes, elena.notes);
  assert.equal(edited.opportunity.id, contact.opportunity.id);
  const history = await query("studio",
    "SELECT from_stage, to_stage FROM crm.stage_change WHERE opportunity_id=$1 ORDER BY version",
    [contact.opportunity.id]);
  assert.deepEqual(history.rows, [
    { from_stage: null, to_stage: "new" }, { from_stage: "new", to_stage: edited.opportunity.stageId },
  ]);
  if (process.platform !== "win32") {
    assert.equal((await stat(join(dir, "master.key"))).mode & 0o777, 0o600);
  }
  await store.close();
  await rename(join(dir, "master.key"), join(dir, "held.key"));
  await assert.rejects(openStore(dir), /Restore the demo master.key/);
  await rename(join(dir, "held.key"), join(dir, "master.key"));
  store = await openStore(dir);
  assert.deepEqual((await store.execute(token, "studio", "GET")).contacts[0], edited);
  assert.equal((await store.execute(token, "studio", "GET")).contacts.length, 21);

  await t.test("the HTTP boundary requires the expected origin and workspace on writes", async () => {
    const origin = process.env.GROOVY_DEMO_ORIGIN || "http://127.0.0.1:3000";
    const request = (method: string, query: string, value?: string, headers: HeadersInit = {}) =>
      handleCrm(new Request(origin + "/api/crm" + query, {
        method, body: value, headers: { "content-type": "application/json", ...sessionHeaders("groovy_session=" + token), ...headers },
      }), async () => store);
    const q = "?workspace=studio";
    const json = JSON.stringify({ name: "Kim" });
    assert.equal((await request("POST", q, json)).status, 403);
    assert.equal((await request("PATCH", q, json, { origin: "https://other.invalid" })).status, 403);
    assert.equal((await request("GET", "", undefined, { host: "other.invalid" })).status, 403);
    assert.equal((await request("POST", "", json, { origin })).status, 400);
    assert.equal((await request("GET", q + "&workspace=harbor")).status, 400);
    assert.equal((await request("POST", q, "bad json", { origin })).status, 400);
    assert.equal((await request("POST", q, json, { origin, "content-type": "text/plain" })).status, 415);
    assert.equal((await request("POST", q, "x".repeat(32769), { origin })).status, 413);
    assert.equal((await request("GET", "?workspace=invalid")).status, 403);
    assert.equal((await request("GET", "?workspace=!")).status, 404);
    const home = await request("GET", "");
    assert.equal(home.status, 200);
    assert.equal(home.headers.get("cache-control"), "private, no-store");
    assert.equal((await home.json()).workspaceId, "studio");
    const posted = await request("POST", q, json, { origin });
    assert.equal(posted.status, 201);
    const kim = (await posted.json()).contacts[0];
    const moved = await request("PATCH", q, JSON.stringify({ id: kim.id, version: 1, stageId: "won" }), { origin });
    assert.equal(moved.status, 200);
    assert.equal((await moved.json()).contacts[0].opportunity.stageId, "won");
  });
});
