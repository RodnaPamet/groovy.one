import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerOwner } from "./owner";
import { demoStore, inWorkspace } from "../../src/server/store";
import { newToken } from "../../src/server/credentials";
import { nextOwner } from "../../src/server/routing";
import type { Inquiry, Settings } from "../../src/features/forms/schema";

test("coverage uses the client day across daylight saving", () => {
  const rule = {
    zone: "America/New_York",
    start: 9,
    end: 17,
    minutes: 60,
    revision: 1,
    roster: ["a", "b"],
    cursor_id: "a",
  };
  const members = new Map([
    ["a", "A"],
    ["b", "B"],
  ]);
  assert.deepEqual(nextOwner(rule, members, new Date("2026-03-07T13:00Z")), {
    reason: "closed",
  });
  assert.deepEqual(nextOwner(rule, members, new Date("2026-03-08T13:00Z")), {
    owner: "b",
  });
  assert.deepEqual(nextOwner(rule, members, new Date("2026-03-08T21:00Z")), {
    reason: "closed",
  });
});
test("assignment rotates active reps, retains one alert and preserves original deadline on recovery", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "route-test-"));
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
      settings: Settings;
    }>;
  const { form } = (await store.manage(owner, "studio", "forms", {
    action: "publish",
    previous: null,
    form: { fields: ["email"], title: "Contact", consent: "Please reply." },
  })) as { form: { id: string } };
  const submit = (email = "sample@example.test") =>
    store.intake(form.id, { submissionId: randomUUID(), email, consent: true });
  const processAll = { action: "process" },
    retry = { action: "retry" },
    inbox = { action: "inbox" };
  await submit();
  const {
    entries: [first],
  } = await call(processAll);
  assert.equal(first.assignment?.reason, "empty");
  assert.ok(first.assignment?.alert);
  assert.equal(
    Date.parse(first.assignment.due) - Date.parse(first.at),
    3600000,
  );
  assert.deepEqual((await call(retry)).entries, [first]);
  const email = "staff@example.test";
  const { code } = (await store.manage(owner, "studio", "team", {
    action: "invite",
    email,
    role: "editor",
  })) as { code: string };
  await store.session("", {
    action: "register",
    email,
    code,
    password: newToken(),
  });
  const { settings } = await call(inbox);
  const [admin, editor] = Object.keys(settings.people);
  assert.equal(settings.people[editor], email);
  const configure = {
    action: "configureRoute",
    roster: [editor, admin],
    start: 0,
    end: 24,
    minutes: 15,
    revision: 0,
  };
  await assert.rejects(call({ ...configure, end: 0 }), { status: 400 });
  await assert.rejects(call(configure, "harbor"), { status: 409 });
  await call(configure);
  await assert.rejects(call(configure), { status: 409 });
  const [saved] = (await call(retry)).entries;
  assert.equal(saved.assignment?.owner, editor);
  assert.equal(saved.assignment?.alert, first.assignment.alert);
  assert.equal(saved.assignment?.due, first.assignment.due);
  assert.deepEqual((await call(retry)).entries, [saved]);
  await submit();
  await submit();
  const { entries } = await call(processAll);
  assert.deepEqual(
    entries.map((e) => e.assignment?.owner),
    [editor, admin, editor],
  );
  assert.equal(new Set(entries.map((e) => e.assignment?.deal)).size, 3);
  assert.equal(
    Date.parse(entries[0].assignment!.due) - Date.parse(entries[0].at),
    900000,
  );
  await store.db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE NONE");
    await tx.query("UPDATE iam.account SET disabled=true WHERE id=$1", [
      editor,
    ]);
  });
  await submit("another@example.test");
  await submit();
  const after = await call(processAll);
  assert.deepEqual(
    after.entries.slice(0, 2).map((e) => e.assignment?.owner),
    [admin, admin],
  );
  await submit();
  process.env.GROOVY_PIPELINE_READ_ONLY = "1";
  try {
    assert.equal(
      (await call(processAll)).entries[0].assignment?.reason,
      "paused",
    );
  } finally {
    delete process.env.GROOVY_PIPELINE_READ_ONLY;
  }
  const recovered = await call(retry);
  assert.equal(recovered.entries[0].assignment?.owner, admin);
  assert.deepEqual((await call(processAll)).entries, recovered.entries);
  const read = (sql: string) =>
    inWorkspace(store.db, owner, "studio", (tx) => tx.query(sql));
  const links = await read(
    `SELECT c.receipt_id FROM crm.lead_claim c JOIN crm.record_item t ON t.workspace_id=c.workspace_id AND t.work_id=c.receipt_id AND t.deal_id=c.deal_id AND t.revision=1 JOIN crm.opportunity o ON o.workspace_id=c.workspace_id AND o.id=c.deal_id AND o.owner_id=c.owner_id`,
  );
  assert.equal(links.rows.length, 6);
  assert.deepEqual((await call(inbox, "harbor")).entries, []);
});
