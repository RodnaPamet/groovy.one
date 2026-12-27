import { randomUUID } from "node:crypto";
import * as publicRoute from "../../src/app/api/intake/route";
import type { Published, Inquiry } from "../../src/features/forms/schema";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerOwner } from "./owner";
import { demoStore, inWorkspace } from "../../src/server/store";
import { POST, dynamic, runtime } from "../../src/app/api/forms/route";
import { sessionHeaders } from "./session-headers";
import { maintainContacts } from "../../src/server/disposition";
import { encrypt, decrypt } from "../../src/server/protection";
import { wrappingKey } from "../../src/server/workspace-keys";
import { newToken } from "../../src/server/credentials";

test("immutable published forms, isolated intake and withdrawal", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "forms-test-"));
  delete process.env.GROOVY_MASTER_KEY_FILE;
  process.env.GROOVY_DATA_DIR = dir;
  const store = await demoStore();
  t.after(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const owner = await registerOwner(store, dir);

  const origin = "http://127.0.0.1:3000";
  assert.equal(runtime, "nodejs");
  assert.equal(dynamic, "force-dynamic");
  async function call(
    body: object,
    status = 200,
    token = owner,
    workspace = "studio",
  ): Promise<{ form: Published; entries: Inquiry[] }> {
    const response = await POST(
      new Request(origin + "/api/forms?workspace=" + workspace, {
        method: "POST",
        headers: {
          ...sessionHeaders("groovy_session=" + token),
          origin,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );
    const data = await response.json();
    assert.equal(response.status, status, data.code);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    return data;
  }
  assert.equal(publicRoute.runtime, "nodejs");
  assert.equal(publicRoute.dynamic, "force-dynamic");
  async function visitor(id: string, body?: object, status = 200) {
    const req = new Request(origin + "/api/intake?id=" + id, {
      method: body ? "POST" : "GET",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const response = await (body ? publicRoute.POST : publicRoute.GET)(req);
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    return data;
  }
  const read = { action: "read" };
  assert.equal((await call(read)).form, null);
  const form = {
    title: "Get a quote",
    fields: ["email", "name"],
    consent: "Contact me about my inquiry.",
  };
  const publish = { action: "publish", previous: null, form };
  await call({ ...publish, form: { ...form, fields: ["name"] } }, 400);
  await call(
    { ...publish, form: { ...form, fields: ["email", "email"] } },
    400,
  );
  const email = "staff@example.test";
  const { code } = (await store.manage(owner, "studio", "team", {
    action: "invite",
    email,
    role: "editor",
  })) as { code: string };
  const editor = await store.session("", {
    action: "register",
    email,
    code,
    password: newToken(),
  });
  await call(publish, 403, editor.token);
  const { form: first } = await call(publish);
  assert.equal(first.version, 1);
  assert.equal(first.consentVersion, 1);
  assert.deepEqual(await visitor(first.id), first);
  assert.equal((await call(read, 200, owner, "harbor")).form, null);
  await call(publish, 409);
  const submission = {
    submissionId: randomUUID(),
    name: "Canary",
    email: "visitor@example.test",
    consent: true,
  };
  await visitor("bad", undefined, 400);
  await visitor(randomUUID(), undefined, 410);
  await visitor(first.id + "&id=" + first.id, undefined, 400);
  await visitor(first.id + "&workspace=harbor", submission, 400);
  await visitor(first.id, { ...submission, workspace: "harbor" }, 400);
  await visitor(first.id, { ...submission, consent: false }, 400);
  await visitor(first.id, { ...submission, name: "x".repeat(33000) }, 413);
  await visitor(first.id, { ...submission, email: "invalid" }, 400);
  assert.deepEqual(await visitor(first.id, submission), { accepted: true });
  const second = (
    await call({
      ...publish,
      previous: first.id,
      form: { ...form, fields: ["phone"] },
    })
  ).form;
  assert.equal(second.consentVersion, 1);
  await visitor(first.id, submission, 410);
  await visitor(second.id, submission, 400);
  await visitor(second.id, {
    submissionId: randomUUID(),
    phone: "+12025550123",
    consent: true,
  });
  const third = (
    await call({
      ...publish,
      previous: second.id,
      form: { ...form, consent: "Please call me." },
    })
  ).form;
  assert.equal(third.version, 3);
  assert.equal(third.consentVersion, 2);
  const withdraw = { action: "withdraw", previous: third.id };
  await call(withdraw, 409, owner, "harbor");
  assert.equal((await call(withdraw)).form.active, false);
  await call(withdraw, 409);
  await visitor(third.id, undefined, 410);
  const receipts = (workspace: string) =>
    inWorkspace(store.db, owner, workspace, (tx) =>
      tx.query("SELECT * FROM crm.form_receipt"),
    );
  assert.equal((await receipts("harbor")).rows.length, 0);
  const accepted = (await receipts("studio")).rows;
  assert.equal(accepted.length, 2);
  assert.ok(
    accepted.every(
      (r) => !Buffer.from(r.payload_enc as Uint8Array).includes("visitor"),
    ),
  );
  assert.equal(
    (await store.db.query("SELECT * FROM crm.form_receipt")).rows.length,
    0,
  );
  const fourth = (await call({ ...publish, previous: third.id })).form;
  const root = await readFile(join(dir, "master.key"));
  // P04.A receipts used the internal ID as their only authenticated binding.
  const legacy = randomUUID();
  await store.db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE NONE");
    const {
      rows: [{ wrapped }],
    } = await tx.query<{ wrapped: Uint8Array }>(
      "SELECT wrapped FROM crm.hosted_form WHERE id=$1",
      [first.id],
    );
    const context = (purpose: string) =>
      Buffer.from(
        JSON.stringify(["hosted-v1", "studio", first.id, 1, 1, purpose]),
      );
    const key = decrypt(wrappingKey(root), context("key"), wrapped);
    const sealed = encrypt(
      key,
      context(legacy),
      Buffer.from(
        JSON.stringify({
          name: "Legacy",
          email: "legacy@example.test",
          consent: true,
        }),
      ),
    );
    await tx.query(
      "INSERT INTO crm.form_receipt(workspace_id,id,form_id,payload_enc) VALUES('studio',$1,$2,$3)",
      [legacy, first.id, sealed],
    );
  });
  const foreign = (await call(publish, 200, owner, "harbor")).form;
  const touch = {
    policy: "optional-v1",
    allowed: true,
    ref: fourth.id,
    utm_campaign: "Spring",
    domain: "NEWS.example",
  };
  const inquiry = { ...submission, submissionId: randomUUID(), touch };
  await visitor(fourth.id, { ...inquiry, submissionId: undefined }, 400);
  await visitor(
    fourth.id,
    { ...inquiry, touch: { ...touch, allowed: false } },
    400,
  );
  await visitor(
    fourth.id,
    { ...inquiry, touch: { ...touch, domain: "example.test/?secret" } },
    400,
  );
  await visitor(fourth.id, inquiry);
  await visitor(fourth.id, { ...inquiry, name: "Overwritten" });
  await visitor(fourth.id, {
    ...inquiry,
    submissionId: randomUUID(),
    email: "Visitor@example.test",
    touch: { ...touch, utm_campaign: "Summer" },
  });
  await visitor(fourth.id, {
    ...inquiry,
    submissionId: randomUUID(),
    touch: { ...touch, ref: foreign.id },
  });
  await visitor(fourth.id, submission);
  const inbox = { action: "inbox" },
    processAll = { action: "process" };
  await call(processAll, 403, editor.token);
  assert.deepEqual((await call(inbox, 200, owner, "harbor")).entries, []);
  const pending = (await call(inbox)).entries;
  assert.equal(pending.length, 7);
  assert.ok(pending.every((e) => e.decision === "pending"));
  const entries = (await call(processAll)).entries;
  assert.deepEqual(
    entries.map((e) => e.decision),
    ["matched", "matched", "matched", "matched", "new", "new", "new"],
  );
  assert.deepEqual((await call(processAll)).entries, entries);
  assert.equal(entries[0].contactId, entries[6].contactId);
  assert.equal(entries[0].touch, null);
  assert.equal(entries[1].touch, null);
  assert.equal(entries[0].first?.utm_campaign, "Spring");
  assert.equal(entries[0].last?.utm_campaign, "Summer");
  assert.equal(entries[3].touch?.domain, "news.example");
  assert.equal(entries[3].answers.name, "Canary");
  assert.equal(entries[3].consentVersion, 3);
  assert.equal(entries[6].consent, form.consent);
  assert.equal(entries[4].submissionId, legacy);
  const fifth = (
    await call({
      ...publish,
      previous: fourth.id,
      form: { ...form, fields: ["email", "phone", "name"] },
    })
  ).form;
  const conflict = { ...submission, phone: "+12025550123" };
  await visitor(fifth.id, conflict);
  const [review] = (await call(processAll)).entries;
  assert.equal(review.decision, "review");
  assert.equal(review.candidates.length, 2);
  const resolve = {
    action: "resolve",
    id: review.id,
    contactId: entries[0].contactId,
  };
  await call(
    {
      ...resolve,
      contactId: (await store.execute(owner, "harbor", "GET")).contacts[0].id,
    },
    409,
  );
  await call({ ...resolve, id: randomUUID() }, 409);
  assert.equal((await call(resolve)).entries[0].decision, "resolved");
  await call(resolve, 409);
  const contactId = entries[0].contactId;
  await store.manage(owner, "studio", "preferences", {
    action: "erasure",
    contactId,
    revision: 0,
    policy: "v1",
    evidence: "request-1",
  });
  await maintainContacts(store.db, root, owner, "studio", {
    action: "erase",
    contactId,
    version: 1,
  });
  await visitor(fifth.id, { ...conflict, submissionId: randomUUID() });
  assert.equal((await call(processAll)).entries.length, 2);
  const after = (await receipts("studio")).rows;
  assert.equal(after.filter((r) => r.payload_enc === null).length, 6);
  assert.equal(after.filter((r) => r.decision === "blocked").length, 1);
  await store.db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE NONE");
    await tx.query(
      "UPDATE crm.hosted_form SET schema_enc='bad'::bytea WHERE id=$1",
      [fifth.id],
    );
  });
  await visitor(fifth.id, undefined, 503);
});
