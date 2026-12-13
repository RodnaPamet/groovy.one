import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerOwner } from "./owner";
import { demoStore, inWorkspace } from "../../src/server/store";
import { POST, dynamic, runtime } from "../../src/app/api/preferences/route";
import { rotateWorkspace } from "../../src/server/key-migration";
import { sessionHeaders } from "./session-headers";
import { newToken } from "../../src/server/credentials";
import type { Preview } from "../../src/server/imports";
import type { PreferenceView } from "../../src/server/preferences";

test("scoped permissions, reviewed imports, point-wide blocks and encrypted evidence", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "preference-test-"));
  delete process.env.GROOVY_MASTER_KEY_FILE;
  process.env.GROOVY_DATA_DIR = dir;
  const store = await demoStore();
  t.after(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const owner = await registerOwner(store, dir);
  const db = store.db;
  const origin = "http://127.0.0.1:3000";
  assert.equal(runtime, "nodejs");
  assert.equal(dynamic, "force-dynamic");
  async function call(
    body: object,
    status = 200,
    token = owner,
    workspace = "studio",
  ): Promise<PreferenceView> {
    const response = await POST(
      new Request(origin + "/api/preferences?workspace=" + workspace, {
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
  const list = async () =>
    (await store.execute(owner, "studio", "GET")).contacts;
  const before = await list();
  const contactId = before[0].id;
  const check = {
    action: "check",
    contactId,
    sender: "main",
    purpose: "marketing",
  };
  const proof = { evidence: "proof-123", policy: "v1.0" };
  const view = await call(check);
  assert.equal(view.reason, "unknown");
  assert.equal(view.points.length, 2);
  const [email, phone] = view.points;
  const change = {
    ...check,
    ...proof,
    point: email,
    revision: 0,
    action: "grant",
  };
  await call({ ...change, evidence: " " }, 400);
  await call({ ...change, point: undefined }, 400);
  await call({ ...change, point: { ...email, value: before[1].email } }, 409);
  await call({ ...change, action: "resolve" }, 409);
  await call(check, 404, owner, "harbor");
  await call(change);
  const granted = await call(check);
  assert.equal(granted.eligible, true);
  assert.ok(Date.parse(granted.checkedAt) >= Date.parse(granted.history[0].at));
  assert.equal((await call({ ...check, point: phone })).eligible, false);
  assert.equal((await call({ ...check, sender: "branch" })).eligible, false);
  assert.equal(
    (await call({ ...check, purpose: "reminders" })).eligible,
    false,
  );
  await call({ ...change, revision: 1, action: "withdraw" });
  await call(change, 409);
  assert.equal((await call(check)).reason, "withdrawn");
  assert.equal(
    (await call({ ...check, purpose: "reminders" })).reason,
    "unknown",
  );

  const compare = { ...check, point: email, compareRevision: 1 };
  const snapshot = await call(compare);
  assert.equal(snapshot.eligible, false);
  assert.equal(snapshot.decisionRevision, 2);
  assert.deepEqual(snapshot.comparison, {
    revision: 1,
    reason: "eligible",
    decisionRevision: 1,
  });
  assert.equal(
    (await call({ ...compare, compareRevision: 0 })).comparison?.reason,
    "unknown",
  );
  assert.equal(
    (await call({ ...compare, purpose: "reminders" })).comparison?.reason,
    "unknown",
  );
  await call({ ...compare, point: undefined }, 400);
  await call({ ...compare, compareRevision: 3 }, 400);
  const run = async (body: object) =>
    store.manage(owner, "studio", "imports", body) as Promise<Preview>;
  const merge = async (email: string, phone: string, choice: string) => {
    const input = {
      source: "forms",
      region: "INT",
      rows: [
        {
          external: "alias",
          name: "Shared",
          company: "",
          malformed: false,
          email,
          phone,
        },
      ],
    };
    const { stamp } = await run({ action: "preview", input });
    const result = await run({
      action: "commit",
      input,
      stamp,
      choices: [choice],
    });
    assert.equal(result.rows[0].state, choice === "new" ? "created" : "linked");
  };
  await merge("", "", "new");
  const shared = (await list()).find((c) => c.name === "Shared")!.id;
  const other = { ...check, contactId: shared };
  assert.equal((await call(other)).reason, "missing");
  await merge("alias@example.test", phone.value, shared);
  const linked = (await list()).find((c) => c.id === shared)!;
  assert.equal(linked.phone, "");
  await store.execute(owner, "studio", "PATCH", {
    id: shared,
    version: linked.version,
    phone: phone.value,
  });
  const atPhone = { ...other, point: phone };
  assert.equal((await call(atPhone)).reason, "unknown");
  await call({ ...change, revision: 2, point: phone });
  assert.equal((await call(atPhone)).reason, "unknown");
  await call({ ...atPhone, ...proof, revision: 3, action: "grant" });
  await call({ ...change, point: phone, revision: 4, action: "suppress" });
  await merge("second@example.test", "+442079460044", shared);
  const blocked = await call(atPhone);
  assert.equal(blocked.points.length, 4);
  assert.equal(blocked.reason, "suppressed");
  assert.equal(
    (await call({ ...atPhone, sender: "branch", purpose: "reminders" })).reason,
    "suppressed",
  );
  await call({ ...atPhone, ...proof, revision: 5, action: "grant" }, 409);
  await call({ ...atPhone, ...proof, revision: 5, action: "resolve" });
  assert.equal((await call(atPhone)).reason, "unknown");
  assert.equal((await call({ ...check, point: phone })).reason, "unknown");
  await call({ ...atPhone, ...proof, revision: 6, action: "grant" });
  const after = await call({ ...atPhone, compareRevision: 5 });
  assert.equal(after.comparison?.reason, "suppressed");
  assert.equal(after.eligible, true);
  assert.equal(
    (await call({ ...atPhone, compareRevision: 6 })).comparison?.reason,
    "unknown",
  );
  assert.equal(
    (await call({ ...atPhone, compareRevision: 3 })).comparison?.reason,
    "unknown",
  );
  const erase = { contactId: shared, ...proof, revision: 7, action: "erasure" };
  await call(erase);
  await call({ ...erase, revision: 8 }, 409);
  assert.equal((await call(atPhone)).reason, "erasure");
  assert.equal((await call(other)).reason, "erasure");
  const download = { contactId: shared, action: "export" };
  const exported = await call(download);
  assert.deepEqual(
    exported.history.map((e) => e.kind),
    ["erasure", "grant", "resolve", "grant"],
  );
  assert.equal(exported.history[0].target, null);
  assert.equal(exported.history[1].evidence, proof.evidence);
  assert.equal("notes" in exported, false);
  await call(download, 404, owner, "harbor");
  const invited = (await store.manage(owner, "studio", "team", {
    action: "invite",
    email: "editor@example.test",
    role: "editor",
  })) as { code: string };
  const { token } = await store.session("", {
    action: "register",
    password: newToken(),
    code: invited.code,
    email: "editor@example.test",
  });
  await call(download, 403, token!);
  await call(check, 403, token!);
  await call(change, 403, token!);
  const entries = (user: string) =>
    inWorkspace(
      db,
      user,
      "studio",
      async (tx) =>
        (
          await tx.query<{ payload_enc: Uint8Array }>(
            "SELECT payload_enc FROM crm.preference_event",
          )
        ).rows,
    );
  assert.deepEqual(await entries(token!), []);
  const rows = await entries(owner);
  assert.equal(rows.length, 8);
  assert.ok(
    rows.every((r) => !Buffer.from(r.payload_enc).includes(proof.evidence)),
  );
  await assert.rejects(
    inWorkspace(db, owner, "studio", (tx) =>
      tx.exec("DELETE FROM crm.preference_event"),
    ),
    /permission denied/,
  );
  const jobs = await inWorkspace(db, owner, "studio", (tx) =>
    tx.query(
      "SELECT revision FROM jobs.outbox WHERE kind='preference.changed' ORDER BY revision",
    ),
  );
  assert.deepEqual(
    jobs.rows.map((j) => j.revision),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
  const key = await readFile(join(dir, "master.key"));
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.exec(
        "SET LOCAL ROLE NONE; UPDATE crm.preference_event SET point_index=(SELECT point_index FROM crm.preference_event WHERE revision=3) WHERE revision=1",
      );
      await rotateWorkspace(tx, key, "studio", 1);
    }),
    /Invalid preference index/,
  );
  await db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE NONE");
    await rotateWorkspace(tx, key, "studio", 1);
  });
  assert.deepEqual((await call(download)).history, exported.history);
  assert.equal((await call(atPhone)).eligible, false);
  await store.execute(owner, "studio", "PATCH", {
    id: contactId,
    version: before[0].version,
    email: "invalid..address@example.test",
    phone: "020 1234 5678",
  });
  const removed = await call(check);
  assert.equal(removed.reason, "missing");
  assert.deepEqual(removed.history, []);
  assert.equal(removed.hiddenCount, 4);
  await call(compare, 409);
  const filtered = await call({ action: "export", contactId });
  assert.equal(filtered.hiddenCount, 4);
  assert.equal(JSON.stringify(filtered).includes(proof.evidence), false);
  assert.deepEqual(filtered.history, []);
  // The same live session still has contact access after a downgrade.
  await db.transaction(async (tx) => {
    await tx.exec(
      "SET LOCAL ROLE NONE; UPDATE iam.membership SET role='editor' WHERE workspace_id='studio' AND role='admin'",
    );
  });
  assert.ok((await list()).some((person) => person.id === shared));
  await call(download, 403);
  assert.deepEqual(await entries(owner), []);
});
