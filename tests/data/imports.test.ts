import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerOwner } from "./owner";
import { demoStore, inWorkspace } from "../../src/server/store";
import { POST, dynamic, runtime } from "../../src/app/api/imports/route";
import { rotateWorkspace } from "../../src/server/key-migration";
import { sessionHeaders } from "./session-headers";
import { newToken } from "../../src/server/credentials";
import type { ImportInput, Preview } from "../../src/server/imports";

test("admin import preview, restart, source aliases and stale merge protection", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "import-test-"));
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
  ): Promise<Preview> {
    const response = await POST(
      new Request(origin + "/api/imports?workspace=" + workspace, {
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
  const a = {
    name: "  New A ",
    company: "Test",
    external: "canary-ID",
    email: "Alias@Sample.test ",
    phone: "(202) 555-0788",
    malformed: false,
  };
  const b = { ...a, name: "New B", external: "B", email: "b@sample.test" };
  const invalid = { ...a, name: "Secret input", email: "bad" };
  const input: ImportInput = {
    source: " HubSpot ",
    region: "US",
    rows: [
      a,
      b,
      invalid,
      { ...a, malformed: true },
      { ...a, external: "x".repeat(165) },
      { ...a, phone: "123" },
      { ...a, email: "", phone: "", external: "" },
    ],
  };
  const preview = (input: ImportInput) => call({ action: "preview", input });
  const commit = (
    input: ImportInput,
    plan: Preview,
    choices: string[],
    status = 200,
  ) => call({ action: "commit", input, stamp: plan.stamp, choices }, status);
  await call({ action: "preview", input: { ...input, source: " " } }, 400);
  const initial = await preview(input);
  assert.deepEqual(
    initial.rows.map((r) => r.state),
    ["new", "waiting", ...Array(5).fill("invalid")],
  );
  assert.ok(!JSON.stringify(initial).includes("Secret input"));
  assert.deepEqual(await list(), before);
  const applied = await commit(input, initial, [
    "new",
    "",
    ...Array(5).fill("reject"),
  ]);
  assert.equal(applied.rows[1].state, "review");
  assert.deepEqual(applied.rows[1].candidates[0].matches, ["phone"]);
  const done = await commit(input, applied, ["", "new"]);
  assert.deepEqual(
    done.rows.map((r) => r.state),
    ["created", "created", ...Array(5).fill("rejected")],
  );
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await commit(input, initial, ["new", "new"]), done);
  assert.deepEqual(await preview(input), done);
  const people = await list();
  assert.equal(people.length, before.length + 2);
  const first = people.find((c) => c.name === "New A")!,
    second = people.find((c) => c.name === "New B")!;
  assert.equal(first.phone, "+12025550788");
  assert.equal(first.phone, second.phone);
  const update: ImportInput = {
    source: "hubspot",
    region: "INT",
    rows: [{ ...a, email: "new@example.test", phone: "+44 20 7946 0044" }],
  };
  const old = await preview(update);
  assert.deepEqual(old.rows[0].candidates[0].matches, ["source ID"]);
  await store.execute(owner, "studio", "PATCH", {
    id: first.id,
    version: first.version,
    notes: "Concurrent edit",
  });
  await commit(update, old, [first.id], 409);
  const current = await preview(update);
  await commit(update, current, ["new"], 409);
  const linked = await commit(update, current, [first.id]);
  assert.equal(linked.rows[0].state, "linked");
  const live = (await list()).find((c) => c.id === first.id)!;
  assert.equal(live.notes, "Concurrent edit");
  assert.deepEqual(live.opportunity, first.opportunity);
  assert.equal(live.email, "alias@sample.test");
  const find = async (kind: string, value: string) =>
    (
      (await store.manage(owner, "studio", "records", {
        action: "search",
        filter: { kind, value },
      })) as { ids: string[] }
    ).ids;
  assert.deepEqual(await find("email", "new@example.test"), [first.id]);
  assert.deepEqual(await find("phone", "+442079460044"), [first.id]);
  const conflict = { ...update, rows: [{ ...a, phone: "", email: b.email }] };
  const split = await preview(conflict);
  assert.equal(split.rows[0].candidates.length, 2);
  await commit(conflict, split, [second.id], 409);
  await commit(conflict, split, ["reject"]);
  const blank = {
    ...a,
    external: "new-person",
    name: "Imported",
    company: "",
    phone: "",
    email: "",
  };
  const empty = { ...input, rows: [blank] };
  await commit(empty, await preview(empty), ["new"]);
  const fill = {
    ...input,
    rows: [
      {
        ...blank,
        email: "fill@example.test",
        phone: "(202) 555-0828",
        company: "Fill",
      },
    ],
  };
  const target = (await preview(fill)).rows[0].candidates[0];
  await commit(fill, await preview(fill), [target.id]);
  assert.equal((await list()).find((c) => c.id === target.id)?.company, "Fill");
  const collide = {
    ...input,
    rows: [
      { ...a, phone: "", external: "" },
      { ...a, phone: "", email: "new@example.test", external: "other" },
    ],
  };
  const dup = await preview(collide);
  await commit(collide, dup, [first.id, first.id], 409);
  assert.deepEqual(await preview(collide), dup);
  const foreign = await call(
    { action: "preview", input: update },
    200,
    owner,
    "harbor",
  );
  assert.equal(foreign.rows[0].state, "new");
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
  await call({ action: "preview", input }, 403, token!);
  const entries = async (user: string) =>
    inWorkspace(
      db,
      user,
      "studio",
      async (tx) =>
        (
          await tx.query<{ receipt_enc: Uint8Array }>(
            "SELECT receipt_enc FROM crm.import_entry",
          )
        ).rows,
    );
  assert.deepEqual(await entries(token!), []);
  assert.ok(
    (await entries(owner)).every(
      (e) => !Buffer.from(e.receipt_enc).includes("canary-ID"),
    ),
  );
  const key = await readFile(join(dir, "master.key"));
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.exec(
        "SET LOCAL ROLE NONE; UPDATE crm.import_entry SET alias_index=batch_index WHERE ordinal=1 AND alias_index IS NOT NULL",
      );
      await rotateWorkspace(tx, key, "studio", 1);
    }),
    /Invalid import receipt indexes/,
  );
  await db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE NONE");
    await rotateWorkspace(tx, key, "studio", 1);
  });
  assert.deepEqual((await preview(input)).rows, done.rows);
  assert.equal(
    (await preview({ ...update, rows: [{ ...a, email: "", phone: "" }] }))
      .rows[0].candidates[0].id,
    first.id,
  );
});
