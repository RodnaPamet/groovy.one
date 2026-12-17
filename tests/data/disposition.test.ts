import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { demoStore, inWorkspace } from "../../src/server/store";
import { registerOwner } from "./owner";
import { maintainContacts } from "../../src/server/disposition";
import { rotateWorkspace } from "../../src/server/key-migration";
import type { Preview } from "../../src/server/imports";
import type { PreferenceView } from "../../src/server/preferences";
import type { Database, Transaction } from "../../src/server/types";
import { newToken } from "../../src/server/credentials";

test("rollback preserves changes, holds and evidence, erasure prevents return through another source", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "disposition-"));
  delete process.env.GROOVY_MASTER_KEY_FILE;
  process.env.GROOVY_DATA_DIR = dir;
  const store = await demoStore(),
    db = store.db;
  t.after(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const owner = await registerOwner(store, dir);
  const root = await readFile(join(dir, "master.key"));
  const list = async () =>
    (await store.execute(owner, "studio", "GET")).contacts;
  const [existing] = await list();
  const run = (body: object, workspace = "studio", token = owner) =>
    maintainContacts(db, root, token, workspace, body);
  const imports = (body: object, w = "studio") =>
    store.manage(owner, w, "imports", body) as Promise<Preview>;
  const rows = Array.from({ length: 9 }, (_, i) => ({
    name: "Sample " + i,
    email: "p" + i + "@example.test",
    phone: "",
    company: "",
    external: "code" + i,
    malformed: false,
  }));
  rows[0].phone = "+12025550788";
  rows[4].email = existing.email;
  rows[5].email = "invalid";
  const input = { source: "Desk", region: "INT", rows };
  const plan = await imports({ action: "preview", input });
  const choices = [
    "new",
    "new",
    "new",
    "new",
    existing.id,
    "reject",
    "new",
    "new",
    "",
  ];
  const commit = { action: "commit", input, stamp: plan.stamp, choices };
  const first = await imports(commit);
  assert.deepEqual(
    first.rows.map((r) => r.state),
    [
      "created",
      "created",
      "created",
      "created",
      "linked",
      "rejected",
      "created",
      "created",
      "new",
    ],
  );
  const contacts = await list();
  const [subject, edited, clean, held, , , , withNote] = rows.map((r) =>
    contacts.find((c) => c.email === r.email)!,
  );
  const read = (sql: string, args: unknown[] = []) =>
    inWorkspace(db, owner, "studio", (tx) => tx.query(sql, args));
  const entryId = (
    await read("SELECT id FROM crm.import_entry WHERE ordinal=1")
  ).rows[0].id;
  const rollback = { action: "rollback", entryId };
  await assert.rejects(run(rollback, "harbor"), /Batch unavailable/);
  const invite = (await store.manage(owner, "studio", "team", {
    action: "invite",
    role: "editor",
    email: "staff@example.test",
  })) as { code: string };
  const editor = await store.session("", {
    action: "register",
    email: "staff@example.test",
    password: newToken(),
    code: invite.code,
  });
  await assert.rejects(run(rollback, "studio", editor.token), { status: 403 });
  await assert.rejects(
    read("UPDATE crm.contact SET retired=true WHERE id=$1", [clean.id]),
    { code: "42501" },
  );
  await assert.rejects(read("DELETE FROM crm.disposition"), { code: "42501" });
  const info = { contactId: subject.id, version: subject.version };
  const erase = { ...info, action: "erase" };
  await assert.rejects(run({ ...erase, version: 99 }), /Refresh/);
  await assert.rejects(run({ ...erase, contactId: randomUUID() }), /No active/);
  await assert.rejects(run(erase), /Recorded erasure/);
  await run({ action: "hold", contactId: held.id, version: 1 });
  await run({ ...info, action: "hold" });
  await assert.rejects(run({ ...info, action: "hold" }), /already set/);
  const note = { kind: "note", value: "private-canary" };
  for (const item of [
    note,
    { kind: "email", value: "Extra@Example.test" },
    { kind: "phone", value: "+44 20 7946 0044" },
  ])
    await store.manage(owner, "studio", "records", {
      action: "add",
      contactId: subject.id,
      item,
    });
  await store.manage(owner, "studio", "records", {
    action: "add",
    contactId: withNote.id,
    item: note,
  });
  await store.execute(owner, "studio", "PATCH", {
    id: edited.id,
    version: 1,
    notes: "Keep this edit",
  });
  const check = {
    action: "check",
    contactId: subject.id,
    sender: "main",
    purpose: "marketing",
  };
  const prefs = (body: object) =>
    store.manage(
      owner,
      "studio",
      "preferences",
      body,
    ) as Promise<PreferenceView>;
  const [email, phone] = (await prefs(check)).points;
  const proof = { policy: "v1", evidence: "review-1" };
  await prefs({
    ...check,
    ...proof,
    action: "suppress",
    point: phone,
    revision: 0,
  });
  await prefs({
    ...check,
    ...proof,
    action: "withdraw",
    point: email,
    revision: 1,
  });
  await prefs({
    contactId: subject.id,
    ...proof,
    action: "erasure",
    revision: 2,
  });
  await assert.rejects(run(erase), /Retention hold/);
  const checkImport = async (patch: object, w = "studio") => {
    const modified = {
      ...input,
      source: "Alternate",
      rows: [{ ...rows[0], external: "other", email: "", phone: "", ...patch }],
    };
    return (await imports({ action: "preview", input: modified }, w)).rows[0];
  };
  assert.equal((await checkImport({ email: subject.email })).state, "invalid");
  // Simulate access loss at the write boundary after the first row was processed.
  const interrupted: Database = {
    ...db,
    transaction: <T>(fn: (tx: Transaction) => Promise<T>) =>
      db.transaction(async (tx) => {
        let checks = 0;
        return fn({
          exec: (sql) => tx.exec(sql),
          async query<U>(sql: string, args?: unknown[]) {
            if (sql.includes("crm.has_access") && ++checks === 4)
              await tx.query("SELECT set_config('app.actor_id',$1,true)", [
                randomUUID(),
              ]);
            return tx.query<U>(sql, args);
          },
        });
      }),
  };
  await assert.rejects(
    maintainContacts(interrupted, root, owner, "studio", rollback),
    /Contact or grant changed/,
  );
  assert.equal(
    (await read("SELECT * FROM crm.disposition WHERE entry_id IS NOT NULL"))
      .rows.length,
    0,
  );
  assert.ok((await list()).some((c) => c.id === clean.id));
  const outcomes = await run(rollback);
  assert.deepEqual(
    outcomes.map((o) => o.result),
    [
      "review",
      "review",
      "compensated",
      "review",
      "review",
      "skipped",
      "compensated",
      "review",
    ],
  );
  assert.deepEqual(await run(rollback), outcomes);
  assert.equal(
    (await list()).find((c) => c.id === edited.id)?.notes,
    "Keep this edit",
  );
  assert.ok(!(await list()).some((c) => c.id === clean.id));
  const resumed = await imports({ action: "preview", input });
  assert.equal(resumed.rows[0].reason, "Queued for rollback review");
  assert.equal(resumed.rows[2].reason, "Rolled back");
  assert.equal(resumed.rows[8].reason, "Batch closed for rollback");
  await assert.rejects(
    imports({ ...commit, choices: [...choices.slice(0, 8), "new"] }),
    { code: "STALE_IMPORT" },
  );
  await run({ ...info, action: "release" });
  await store.manage(owner, "studio", "pipelines", {
    action: "createDeal",
    contactId: subject.id,
    title: "Erase extra",
    stageId: "new",
    currency: "EUR",
    amountMinor: 123,
    probability: 30,
  });
  await run(erase);
  assert.deepEqual(
    (
      await read(
        "SELECT owner_id,value_cents::int FROM crm.opportunity WHERE contact_id=$1 AND NOT is_primary",
        [subject.id],
      )
    ).rows,
    [{ owner_id: null, value_cents: 0 }],
  );
  assert.ok(!(await list()).some((c) => c.id === subject.id));
  await assert.rejects(
    store.manage(owner, "studio", "records", {
      action: "detail",
      contactId: subject.id,
    }),
    { status: 404 },
  );
  assert.equal(
    (
      await read("SELECT * FROM crm.record_item WHERE contact_id=$1", [
        subject.id,
      ])
    ).rows.length,
    0,
  );
  assert.equal(
    (
      await read("SELECT * FROM crm.preference_event WHERE contact_id=$1", [
        subject.id,
      ])
    ).rows.length,
    3,
  );
  await db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE NONE");
    await rotateWorkspace(tx, root, "studio", 1);
  });
  for (const patch of [
    { email: subject.email.toUpperCase() },
    { phone: "+1 202 555 0788" },
    { email: "extra@example.test" },
    { phone: "+442079460044" },
  ]) {
    const r = await checkImport(patch);
    assert.equal(r.state, "invalid");
    assert.equal(r.separate, false);
    assert.deepEqual(r.candidates, []);
    assert.equal((await checkImport(patch, "harbor")).state, "new");
  }
  const retry = {
    ...input,
    rows: [{ ...rows[0], email: "changed@example.test", phone: "" }],
  };
  const excluded = await imports({ action: "preview", input: retry });
  assert.equal(excluded.rows[0].state, "invalid");
  await assert.rejects(
    imports({
      ...commit,
      input: retry,
      stamp: excluded.stamp,
      choices: ["new"],
    }),
    { code: "IMPORT_CONFLICT" },
  );
  assert.equal(
    (
      await imports({
        ...commit,
        input: retry,
        stamp: excluded.stamp,
        choices: ["reject"],
      })
    ).rows[0].state,
    "rejected",
  );
  // No address is required to erase a name-only record.
  const person = (await list()).find((p) => p.id === held.id)!;
  await run({ action: "release", contactId: held.id, version: 1 });
  await store.execute(owner, "studio", "PATCH", {
    id: person.id,
    version: 1,
    email: "",
  });
  await prefs({ action: "erasure", contactId: held.id, revision: 3, ...proof });
  await run({ action: "erase", contactId: held.id, version: 2 });
  // Retiring a contact after an intervening address edit preserves both
  // the original request's destination and the one present at execution.
  await prefs({
    action: "erasure",
    contactId: edited.id,
    revision: 4,
    ...proof,
  });
  await store.execute(owner, "studio", "PATCH", {
    id: edited.id,
    version: 2,
    email: "changed-again@example.test",
  });
  assert.equal((await checkImport({ email: edited.email })).state, "invalid");
  await run({ action: "erase", contactId: edited.id, version: 3 });
  for (const email of [edited.email, "changed-again@example.test"])
    assert.equal((await checkImport({ email })).state, "invalid");
});
