import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, randomBytes } from "node:crypto";
import { registerOwner } from "./owner";
import { demoStore, inWorkspace } from "../../src/server/store";
import { POST, dynamic, runtime } from "../../src/app/api/records/route";
import { loadWorkspaceKey } from "../../src/server/workspace-keys";
import { rotateWorkspace } from "../../src/server/key-migration";
import { recordCrypto } from "../../src/server/protection";
import { openItem, type Row } from "../../src/server/record-values";
import { sessionHeaders } from "./session-headers";
import { newToken } from "../../src/server/credentials";

test("encrypted contact graph, typed filters, personal views and scoped exports survive rotation", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "record-test-"));
  delete process.env.GROOVY_MASTER_KEY_FILE;
  process.env.GROOVY_DATA_DIR = dir;
  const store = await demoStore();
  t.after(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const owner = await registerOwner(store, dir);
  const url = "http://127.0.0.1:3000";
  const request = async (
    body: object,
    status = 200,
    token = owner,
    workspace = "studio",
  ) => {
    const response = await POST(
      new Request(url + "/api/records?workspace=" + workspace, {
        method: "POST",
        headers: {
          ...sessionHeaders("groovy_session=" + token),
          origin: url,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );
    const data = await response.json();
    assert.equal(response.status, status, data.code);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    return data;
  };
  assert.equal(runtime, "nodejs");
  assert.equal(dynamic, "force-dynamic");
  const [a, b, c] = (await store.execute(owner, "studio", "GET")).contacts;
  const search = (filter: object, after?: string) =>
    request({ action: "search", filter, after });
  const detail = { action: "detail", contactId: a.id };
  const link = { kind: "link", role: "Billing" };
  const add = (item: object, contactId = a.id) =>
    request({ action: "add", contactId, item });
  const all = { kind: "all" };
  const base = { kind: "field", name: "Renewal", restricted: false };
  const extra = { kind: "phone", value: "+44 (20) 7777 1111" };
  await request({ action: "detail", contactId: randomUUID() }, 404);
  await request(
    { action: "search", filter: { kind: "phone", value: "555" } },
    400,
  );
  await request({ action: "add", item: link, contactId: a.id }, 400);
  await request(
    {
      action: "add",
      item: link,
      contactId: randomUUID(),
      companyName: "Should roll back",
    },
    409,
  );
  await request({
    action: "add",
    contactId: a.id,
    item: link,
    companyName: "North accounts",
  });
  await request({
    action: "add",
    contactId: a.id,
    item: link,
    companyName: "South accounts",
  });
  const result = await request(detail);
  assert.equal(result.companies.length, 2);
  assert.deepEqual(
    result.items.map((r: { item: object }) => r.item),
    [link, link],
  );
  const companyId = result.companies[0].id;
  await request({ action: "add", contactId: b.id, item: link, companyId });
  assert.deepEqual((await search({ kind: "link", companyId })).ids, [
    a.id,
    b.id,
  ]);
  const beta = (await store.execute(owner, "harbor", "GET")).contacts[0];
  await request(
    { action: "add", contactId: beta.id, item: link, companyId },
    409,
    owner,
    "harbor",
  );
  await request(detail, 404, owner, "harbor");
  await add({ ...base, value: false });
  await add({ ...base, value: 0 }, b.id);
  await add({ ...base, value: "0" }, c.id);
  await request(
    { action: "add", item: { ...base, value: true }, contactId: a.id },
    409,
  );
  const privateField = {
    kind: "field",
    name: "Internal forecast",
    value: 0,
    restricted: true,
  };
  const hidden = await add(privateField);
  await add(extra);
  await add(extra, b.id);
  await add({ kind: "email", value: "Alias@Example.test" });
  const note = await add({ kind: "note", value: "Quarterly canary" });
  await request({ action: "remove", id: note.id }, 404);
  const tag = await add({ kind: "tag", value: "Pipeline canary" });
  const tagFilter = { kind: "tag", value: "pipeline CANARY" };
  const view = { kind: "view", name: "Saved canary", filter: tagFilter };
  await request({ action: "add", item: view });
  await request({ action: "add", item: { ...view, filter: privateField } });
  const check = async () => {
    for (const [value, person] of [
      [false, a],
      [0, b],
      ["0", c],
    ] as const)
      assert.deepEqual((await search({ ...base, value })).ids, [person.id]);
    assert.deepEqual((await search(privateField)).ids, [a.id]);
    const absent = await search(base);
    assert.equal(absent.ids.length, 10);
    const rest = await search(base, absent.next);
    assert.equal(rest.next, null);
    assert.deepEqual(
      [...absent.ids, ...rest.ids],
      (await store.execute(owner, "studio", "GET")).contacts
        .slice(3)
        .map((p) => p.id),
    );
    const exported = (await request({ action: "export", filter: all })).records;
    assert.equal(
      exported[0].fields.find((f: { name: string }) => f.name === base.name)
        .value,
      false,
    );
    assert.equal(exported[1].fields[0].value, 0);
    assert.equal(exported[2].fields[0].value, "0");
    assert.deepEqual(exported[3].fields, []);
    assert.deepEqual((await search(tagFilter)).ids, [a.id]);
    assert.deepEqual(
      (await search({ kind: "email", value: a.email.toUpperCase() })).ids,
      [a.id],
    );
    assert.deepEqual(
      (await search({ kind: "email", value: "alias@example.test" })).ids,
      [a.id],
    );
    assert.deepEqual(
      (await search({ kind: "phone", value: "+12025550100" })).ids,
      [a.id],
    );
    assert.deepEqual(
      (await search({ kind: "phone", value: "+442077771111" })).ids,
      [a.id, b.id],
    );
    assert.equal((await search(all)).views.length, 2);
    assert.ok(
      JSON.stringify(await request(detail)).includes("Quarterly canary"),
    );
  };
  await check();
  const invited = (await store.manage(owner, "studio", "team", {
    action: "invite",
    email: "agent@example.test",
    role: "editor",
  })) as { code: string };
  const { token } = await store.session("", {
    action: "register",
    password: newToken(),
    code: invited.code,
    email: "agent@example.test",
  });
  assert.ok(token);
  const limited = await request(detail, 200, token);
  assert.ok(!JSON.stringify(limited).includes("Internal forecast"));
  assert.deepEqual(
    (await request({ action: "search", filter: all }, 200, token)).views,
    [],
  );
  await request({ action: "remove", id: hidden.id }, 404, token);
  await request({ action: "search", filter: privateField }, 403, token);
  await request({ action: "export", filter: all }, 403, token);
  await request(
    { action: "add", item: privateField, contactId: b.id },
    403,
    token,
  );
  const members = (await store.manage(owner, "studio", "team")) as {
    members: { role: string; id: string }[];
  };
  const member = members.members.find((m) => m.role === "editor")!;
  await store.manage(owner, "studio", "team", {
    action: "role",
    id: member.id,
    role: "viewer",
  });
  await request({ action: "remove", id: tag.id }, 403, token);
  const key = await readFile(join(dir, "master.key"));
  const db = store.db;
  const crypto = await inWorkspace(db, owner, "studio", async (tx) => {
    const secret = await loadWorkspaceKey(tx, key, "studio", "records");
    const { rows } = await tx.query<Row>(
      "SELECT * FROM crm.record_item WHERE kind='field'",
    );
    for (const row of rows)
      assert.ok(!Buffer.from(row.payload_enc).includes("Renewal"));
    assert.throws(
      () => openItem(secret, { ...rows[0], value_index: null }),
      /indexes/,
    );
    assert.throws(() =>
      openItem(secret, { ...rows[0], restricted: !rows[0].restricted }),
    );
    return secret;
  });
  assert.throws(
    () =>
      recordCrypto(randomBytes(32), "studio", "support", 1).exactIndex(
        "tag",
        "x",
      ),
    /purpose/,
  );
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.exec(
        "SET LOCAL ROLE NONE; UPDATE crm.contact SET phone_index=email_index",
      );
      await rotateWorkspace(tx, key, "studio", 1);
    }),
    /Invalid phone index/,
  );
  await db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE NONE");
    await rotateWorkspace(tx, key, "studio", 1);
  });
  await check();
  await request({ action: "remove", id: tag.id });
  assert.deepEqual((await search(tagFilter)).ids, []);
  await store.execute(owner, "studio", "PATCH", {
    id: a.id,
    version: a.version,
    phone: "",
  });
  assert.deepEqual(
    (await search({ kind: "phone", value: "+12025550100" })).ids,
    [],
  );
  assert.notDeepEqual(
    crypto.exactIndex("tag", "x"),
    (
      await inWorkspace(db, owner, "harbor", (tx) =>
        loadWorkspaceKey(tx, key, "harbor", "records"),
      )
    ).exactIndex("tag", "x"),
  );
  const cached = await search(privateField);
  assert.equal(cached.views.length, 2);
  const publicQuery = { action: "search", filter: all };
  const before = await request(publicQuery, 200, token);
  const another = await add({ ...privateField, value: 42 }, c.id);
  const after = await request(publicQuery, 200, token);
  assert.deepEqual(after, before);
  assert.equal("total" in after, false);
  for (const param of [
    { sort: privateField.name },
    { total: privateField.name },
    { groupBy: privateField.name },
  ])
    await request({ ...publicQuery, ...param }, 400, token);
  await request({ action: "remove", id: another.id });
  // The account keeps its session and its ordinary view but loses the
  // private saved view and any ability to replay its old filter.
  await db.transaction(async (tx) => {
    await tx.exec(
      "SET LOCAL ROLE NONE; UPDATE iam.membership SET role='editor' WHERE role='admin' AND workspace_id='studio'",
    );
  });
  const visible = await search(all);
  assert.equal(visible.views.length, 1);
  assert.equal(JSON.stringify(visible).includes(privateField.name), false);
  const stale = cached.views.find(
    (v: { item: { filter: { restricted?: boolean } } }) =>
      v.item.filter.restricted,
  );
  await request({ action: "search", filter: stale.item.filter }, 403);
  await request({ action: "export", filter: all }, 403);
  assert.equal(
    JSON.stringify(await request(detail)).includes(privateField.name),
    false,
  );
});
