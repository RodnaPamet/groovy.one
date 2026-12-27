import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerOwner } from "./owner";
import { demoStore, inWorkspace } from "../../src/server/store";
import type { Inquiry } from "../../src/features/forms/schema";

test("quarantine, receipt-only recovery and publication limits are scoped and replay safe", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "screen-test-"));
  delete process.env.GROOVY_MASTER_KEY_FILE;
  process.env.GROOVY_DATA_DIR = dir;
  const store = await demoStore();
  t.after(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const owner = await registerOwner(store, dir);
  const call = (body: object, workspace = "studio") =>
    store.manage(owner, workspace, "forms", body) as Promise<{
      entries: Inquiry[];
    }>;
  const publish = async (workspace: string) =>
    (
      (await store.manage(owner, workspace, "forms", {
        action: "publish",
        previous: null,
        form: {
          fields: ["email", "message"],
          title: "Contact",
          consent: "Please reply.",
        },
      })) as { form: { id: string } }
    ).form.id;
  const id = await publish("studio"),
    other = await publish("harbor");
  const payload = {
    submissionId: randomUUID(),
    email: "lead@example.test",
    message: "Call back",
    consent: true,
  };
  const send = (extra: object = {}) =>
    store.intake(id, { ...payload, ...extra });
  const processAll = { action: "process" },
    inbox = { action: "inbox" };
  const spam = { ...payload, website: "spam.test" };
  assert.deepEqual(await send(spam), { accepted: true });
  await send({
    submissionId: randomUUID(),
    message: "https://first.test https://second.test https://third.test",
  });
  const held = (await call(processAll)).entries;
  assert.deepEqual(
    held.map((e) => e.decision),
    ["quarantine", "quarantine"],
  );
  assert.ok(held.every((e) => !e.assignment && !e.contactId));
  const release = { action: "screen", id: held[1].id, result: "released" };
  await assert.rejects(call(release, "harbor"), { status: 409 });
  await call({ ...release, id: held[0].id, result: "discarded" });
  const released = await call(release);
  assert.equal(released.entries.length, 1);
  assert.equal(released.entries[0].decision, "pending");
  await assert.rejects(call(release), { status: 409 });
  process.env.GROOVY_RECEIPT_ONLY = "1";
  try {
    await assert.rejects(call(processAll), { status: 503 });
    await send({ submissionId: randomUUID() });
    assert.equal((await call(inbox)).entries.length, 2);
  } finally {
    delete process.env.GROOVY_RECEIPT_ONLY;
  }
  assert.deepEqual(
    (await call(processAll)).entries.map((e) => e.decision),
    ["matched", "new"],
  );
  // Force a saturated minute without relying on wall-clock execution speed.
  const window = async (age: number) =>
    store.db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE NONE");
      const count = await tx.query(
        "UPDATE crm.intake_window SET used=60,opened_at=clock_timestamp()-$2::int * interval '1 second' WHERE form_id=$1 RETURNING used",
        [id, age],
      );
      assert.equal(count.rows.length, 1);
    });
  await window(0);
  assert.deepEqual(await send(spam), { accepted: true });
  const request = { submissionId: randomUUID() };
  await assert.rejects(send(request), { status: 429 });
  const count = async () =>
    (
      await inWorkspace(store.db, owner, "studio", (tx) =>
        tx.query("SELECT id FROM crm.form_receipt"),
      )
    ).rows.length;
  assert.equal(await count(), 3);
  assert.deepEqual(await store.intake(other, payload), { accepted: true });
  await window(61);
  await send(request);
  assert.equal(await count(), 4);
});
