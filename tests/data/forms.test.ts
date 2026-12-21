import { randomUUID } from "node:crypto";
import * as publicRoute from "../../src/app/api/intake/route";
import type { Published } from "../../src/features/forms/schema";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerOwner } from "./owner";
import { demoStore, inWorkspace } from "../../src/server/store";
import { POST, dynamic, runtime } from "../../src/app/api/forms/route";
import { sessionHeaders } from "./session-headers";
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
  ): Promise<{ form: Published }> {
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
  await visitor(second.id, { phone: "+12025550123", consent: true });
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
  await store.db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE NONE");
    await tx.query(
      "UPDATE crm.hosted_form SET schema_enc='bad'::bytea WHERE id=$1",
      [fourth.id],
    );
  });
  await visitor(fourth.id, undefined, 503);
});
