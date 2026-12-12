import { sessionHeaders } from "./session-headers";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { GET, POST, PATCH, dynamic, runtime } from "../../src/app/api/crm/route";
import { registerOwner } from "./owner";
import { newToken } from "../../src/server/credentials";
import { handleCrm } from "../../src/server/http";
import { demoStore, inWorkspace } from "../../src/server/store";
import type { CrmData } from "../../src/server/types";

// Never use an operator's configured root key for a disposable test database.
delete process.env.GROOVY_MASTER_KEY_FILE;

const origin = "https://demo.example.test";
const endpoint = origin + "/api/crm?workspace=";
const headers = { origin, "Content-Type": "application/json; charset=utf-8" };

async function expectError(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const body = await response.json();
  assert.equal(body.code, code);
  assert.deepEqual(Object.keys(body).sort(), ["code", "error"]);
  assert.equal(typeof body.error, "string");
  return body.error as string;
}

async function snapshot(response: Response, status = 200): Promise<CrmData> {
  assert.equal(response.status, status);
  return response.json();
}

test("CRM routes use the Node filesystem and always resolve current workspace data", () => {
  assert.equal(runtime, "nodejs");
  assert.equal(dynamic, "force-dynamic");
});

test("the configured API rejects invalid requests before opening the database", async (t) => {
  const previous = process.env.GROOVY_DEMO_ORIGIN;
  t.after(() => restoreEnv("GROOVY_DEMO_ORIGIN", previous));
  process.env.GROOVY_DEMO_ORIGIN = origin;
  let opens = 0;
  const send = (request: Request) => handleCrm(request, async () => {
    opens++;
    throw new Error("should never be reached");
  });
  const url = endpoint + "studio";
  await expectError(await send(new Request(url, { method: "DELETE" })), 405, "METHOD_NOT_ALLOWED");
  await expectError(await send(new Request(url, { method: "POST", headers })), 400, "INVALID_JSON");
  await expectError(await send(new Request(url, {
    method: "POST", headers, body: new Uint8Array([0x22, 0xff, 0x22]),
  })), 400, "INVALID_JSON");
  await expectError(await send(new Request(url, {
    method: "POST", headers: { origin }, body: JSON.stringify({ name: "Ada" }),
  })), 415, "INVALID_MEDIA_TYPE");
  await expectError(await send(new Request(url, { headers: { origin: "https://demo.example.test:8080" } })),
    403, "ACCESS_DENIED");
  await expectError(await send(new Request(url, { headers: { host: "localhost:3000" } })), 403, "ACCESS_DENIED");
  await expectError(await send(new Request(endpoint)), 404, "WORKSPACE_NOT_FOUND");
  assert.equal(opens, 0);
});

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

// Use the actual Next route exports, including the default singleton. Node's
// test runner runs this file in its own process. All writes stay in a temp DB.
test("route-level client isolation and recovery from failed transactions", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "groovy-route-"));
  const previousDir = process.env.GROOVY_DATA_DIR;
  const previousOrigin = process.env.GROOVY_DEMO_ORIGIN;
  process.env.GROOVY_DATA_DIR = dir;
  process.env.GROOVY_DEMO_ORIGIN = origin;
  const store = await demoStore();
  t.after(async () => {
    restoreEnv("GROOVY_DATA_DIR", previousDir);
    restoreEnv("GROOVY_DEMO_ORIGIN", previousOrigin);
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });

  const token = await registerOwner(store, dir);
  const signedIn = { ...headers, ...sessionHeaders("groovy_session=" + token) };
  const read = (client: string) => GET(new Request(endpoint + client, { headers: signedIn }));
  const create = (client: string, data: unknown) =>
    POST(new Request(endpoint + client, { method: "POST", headers: signedIn, body: JSON.stringify(data) }));
  const edit = (client: string, data: unknown) =>
    PATCH(new Request(endpoint + client, { method: "PATCH", headers: signedIn, body: JSON.stringify(data) }));

  const [studio, harbor] = await Promise.all(["studio", "harbor"].map(async (client) => snapshot(await read(client))));
  const target = studio.contacts[0];
  const editToken = { id: target.id, version: target.version };

  await t.test("missing and unknown sessions cannot read or create client records", async () => {
    for (const cookie of ["", "other=" + token, "groovy_session=" + newToken()]) {
      const anonymous = { ...headers, cookie };
      const url = endpoint + "studio";
      const response = await GET(new Request(url, { headers: anonymous }));
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.ok(!JSON.stringify(await response.json()).includes(target.email));
      const write = await POST(new Request(url, {
        method: "POST", headers: anonymous, body: JSON.stringify({ name: "Blocked" }),
      }));
      assert.equal(write.status, 401);
    }
    assert.deepEqual(await snapshot(await read("studio")), studio);
  });

  await t.test("the same contact ID in another workspace is indistinguishable from a missing record", async () => {
    const foreign = await expectError(await edit("harbor", { ...editToken, stageId: "won" }), 404, "CONTACT_NOT_FOUND");
    const missing = await expectError(await edit("harbor", {
      ...editToken, id: "00000000-0000-0000-0000-000000000000", stageId: "won",
    }), 404, "CONTACT_NOT_FOUND");
    assert.equal(foreign, missing);
    assert.deepEqual(await snapshot(await read("harbor")), harbor);
    assert.deepEqual(await snapshot(await read("studio")), studio);
  });

  await t.test("a duplicate email cancels the entire contact and opportunity edit", async () => {
    const duplicate = studio.contacts[1].email.toUpperCase();
    const message = await expectError(await edit("studio", {
      ...editToken, email: duplicate, stageId: "won", value: 0, notes: "Discard this change",
    }), 409, "DUPLICATE_EMAIL");
    assert.equal(message.includes(duplicate), false);
    assert.deepEqual(await snapshot(await read("studio")), studio);
  });

  await t.test("editing a phone-only contact preserves the deal and avoids a phantom stage change", async () => {
    const name = "Ива Йорданова";
    const initial = await snapshot(await create("studio", {
      name: "  " + name + " ", company: "  Портал ", phone: "+1 202 555 0181",
      email: "", owner: "", source: "", value: 999_999_999.99,
    }), 201);
    const saved = initial.contacts.find((row) => row.name === name)!;
    assert.equal(saved.opportunity.title, "Портал");
    assert.equal(saved.opportunity.value, 999_999_999.99);
    assert.equal(saved.owner, "Unassigned");
    assert.equal(saved.source, "Manual");
    const patch = {
      id: saved.id, version: saved.version, name: "Ива Петрова", phone: "", notes: "Първа среща",
      source: "Referral", owner: "New owner", title: "Workshops", value: 0,
    };
    const updated = await snapshot(await edit("studio", patch));
    const contact = updated.contacts.find((row) => row.id === saved.id)!;
    assert.deepEqual(contact.opportunity, { ...saved.opportunity, title: patch.title, value: 0 });
    assert.equal(contact.version, saved.version + 1);
    assert.equal(contact.owner, patch.owner);
    assert.equal(contact.name, patch.name);
    assert.equal(contact.phone, "");
    assert.equal(contact.notes, patch.notes);
    assert.equal(contact.source, patch.source);
    await expectError(await edit("studio", patch), 409, "VERSION_CONFLICT");
    const history = await inWorkspace(store.db, token, "studio", (tx) => tx.query(
      "SELECT from_stage, to_stage FROM crm.stage_change WHERE opportunity_id=$1", [saved.opportunity.id],
    ));
    assert.deepEqual(history.rows, [{ from_stage: null, to_stage: "new" }]);
    assert.deepEqual(await snapshot(await read("harbor")), harbor);
  });

  await t.test("a corrupted encrypted field fails closed and rolls back an unrelated change", async () => {
    // Deliberately swap two ciphertexts in the isolated fixture. The second row
    // will fail authentication when the response snapshot is built after save.
    const before = await snapshot(await read("studio"));
    const swap = () => inWorkspace(store.db, token, "studio", (tx) => tx.query(
      "UPDATE crm.contact SET phone_enc=notes_enc, notes_enc=phone_enc WHERE id=$1", [studio.contacts[1].id],
    ));
    await swap();
    const message = await expectError(await edit("studio", { ...editToken, stageId: "won" }), 500, "DATA_UNAVAILABLE");
    assert.equal(message, "Could not access the local CRM database.");
    assert.deepEqual(await snapshot(await read("harbor")), harbor);
    assert.deepEqual((await store.db.query("SELECT * FROM crm.contact")).rows, []);
    await swap();
    assert.deepEqual(await snapshot(await read("studio")), before);
  });
});
