import { sessionHeaders } from "./session-headers";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { registerOwner } from "./owner";
import { demoStore } from "../../src/server/store";
import {
  claim,
  finish,
  classifyFailure,
  pollBackoff,
  processOne,
} from "../../src/server/jobs";
import { GET, POST, dynamic, runtime } from "../../src/app/api/jobs/route";
import type { JobSummary } from "../../src/server/types";

test("durable local events, leases and reviewed replay", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "groovy-queue-"));
  process.env.GROOVY_DATA_DIR = dir;
  delete process.env.GROOVY_MASTER_KEY_FILE;
  delete process.env.GROOVY_APP_URL;
  delete process.env.GROOVY_IDENTITY_URL;
  const store = await demoStore(),
    db = store.db;
  t.after(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const token = await registerOwner(store, dir);
  const origin = "http://127.0.0.1:3000";
  const request = (body?: object, id = "studio") =>
    new Request(origin + "/api/jobs?workspace=" + id, {
      method: body ? "POST" : "GET",
      headers: {
        origin,
        ...sessionHeaders("groovy_session=" + token),
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  assert.equal(dynamic, "force-dynamic");
  assert.equal(runtime, "nodejs");
  const rows = async () =>
    (await (await GET(request())).json()) as JobSummary[];
  const admin = (sql: string) =>
    db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE NONE");
      return tx.exec(sql);
    });
  const enqueue = () =>
    store.execute(token, "studio", "POST", { name: "Private Canopy" });
  assert.deepEqual(await rows(), []);
  assert.equal(await claim(db), undefined);
  await admin(
    "ALTER TABLE jobs.outbox ADD CONSTRAINT stop_stage CHECK (kind<>'opportunity.stage_entered')",
  );
  await assert.rejects(enqueue(), { code: "23514" });
  assert.equal(
    (await store.execute(token, "studio", "GET")).contacts.length,
    20,
  );
  assert.deepEqual(await rows(), []);
  await admin("ALTER TABLE jobs.outbox DROP CONSTRAINT stop_stage");
  const person = (await enqueue()).contacts[0];
  await store.execute(token, "studio", "PATCH", {
    id: person.id,
    version: 1,
    stageId: "won",
  });
  await store.execute(token, "studio", "PATCH", {
    id: person.id,
    version: 2,
    name: "Private Canary",
  });
  const events = await rows();
  assert.equal(events.length, 5);
  assert.equal(events.filter((x) => x.kind === "contact.updated").length, 2);
  assert.equal(
    events.filter((x) => x.kind === "opportunity.stage_entered").length,
    2,
  );
  assert.equal(JSON.stringify(events).includes("Private"), false);
  assert.deepEqual(await (await GET(request(undefined, "harbor"))).json(), []);
  const a = (await claim(db))!;
  assert.ok(a);
  assert.equal(await finish(db, { ...a, workspace: "harbor" }, "done"), false);
  assert.equal(await finish(db, a, "done"), true);
  assert.equal(await finish(db, a, "done"), false);
  const b = (await claim(db))!;
  assert.equal(await finish(db, b, "permanent"), true);
  const review = { id: b.id, generation: 0 };
  assert.equal((await POST(request({ id: randomUUID() }))).status, 400);
  assert.equal((await POST(request(review, "harbor"))).status, 409);
  assert.equal((await POST(request(review))).status, 200);
  assert.equal((await POST(request(review))).status, 409);
  const c = (await claim(db))!;
  await admin(
    "UPDATE iam.account SET disabled=true; UPDATE iam.account SET disabled=false",
  );
  assert.equal(await finish(db, c, "done"), false);
  assert.equal(await claim(db), undefined);
  const paused = (await rows()).filter((x) => x.state === "paused");
  assert.equal(paused.length, 4);
  const retry = async (job: JobSummary) =>
    assert.equal(
      (await POST(request({ id: job.id, generation: job.generation }))).status,
      200,
    );
  await retry(paused[0]);
  for (let i = 0; i < 4; i++) {
    await admin("UPDATE jobs.outbox SET due=now() WHERE state='queued'");
    const pending = (await claim(db))!;
    assert.equal(await finish(db, pending, "temporary"), true);
  }
  assert.equal(
    (await rows()).find((j) => j.id === paused[0].id)?.state,
    "dead",
  );
  await retry(paused[1]);
  const lost = (await claim(db))!;
  await admin("UPDATE jobs.outbox SET due=now() WHERE state='running'");
  const recovered = (await claim(db))!;
  assert.equal(lost.id, recovered.id);
  assert.notEqual(lost.lease, recovered.lease);
  assert.equal(await finish(db, lost, "done"), false);
  assert.equal(await finish(db, recovered, "done"), true);
  await retry(paused[2]);
  const noMfa = (await claim(db))!;
  await retry(paused[3]);
  await admin("UPDATE iam.account SET totp_enc=NULL");
  assert.equal(await finish(db, noMfa, "done"), true);
  assert.equal(await claim(db), undefined);
  await admin("UPDATE iam.account SET totp_enc=decode('00','hex')");
  assert.equal((await rows()).filter((x) => x.state === "paused").length, 2);
  const records = await db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE NONE");
    return tx.query("SELECT * FROM jobs.receipt");
  });
  assert.equal(records.rows.length, 2);
  assert.equal(await processOne(db), "idle");
  await enqueue();
  await admin(
    "ALTER TABLE jobs.receipt ADD CONSTRAINT stop_receipt CHECK (false) NOT VALID",
  );
  assert.equal(await processOne(db), "permanent");
  await admin("ALTER TABLE jobs.receipt DROP CONSTRAINT stop_receipt");
  assert.equal(await processOne(db), "completed");
  const staleDb = {
    ...db,
    transaction: async <T>(use: Parameters<typeof db.transaction<T>>[0]) =>
      db.transaction(async (tx) => {
        await tx.exec(
          "SET LOCAL ROLE NONE; UPDATE jobs.outbox SET due=now() WHERE state='running'",
        );
        return use(tx);
      }),
  };
  await enqueue();
  assert.equal(await processOne(staleDb), "stale");
  const unavailable = {
    ...staleDb,
    transaction: async <T>(use: Parameters<typeof db.transaction<T>>[0]) => {
      if (++calls === 3) throw Object.assign(Error(), { code: "40001" });
      return staleDb.transaction(use);
    },
  };
  let calls = 0;
  assert.equal(await processOne(unavailable), "stale");
});

test("only retry known transient database failures", () => {
  for (const code of [
    "08006",
    "40001",
    "40P01",
    "53300",
    "55P03",
    "57P01",
    "ECONNRESET",
    "ETIMEDOUT",
  ])
    assert.equal(
      classifyFailure(Object.assign(Error(), { code })),
      "temporary",
    );
  for (const error of [
    null,
    Error(),
    Object.assign(Error(), { code: 0 }),
    Object.assign(Error(), { code: "23514" }),
  ])
    assert.equal(classifyFailure(error), "permanent");
});

test("worker outage polling backs off with bounded jitter", () => {
  for (const bad of [0, -1, 1.5, NaN])
    assert.throws(() => pollBackoff(bad), RangeError);
  for (const [count, max] of [
    [1, 5000],
    [2, 10000],
    [4, 40000],
    [5, 60000],
    [100, 60000],
  ]) {
    const delay = pollBackoff(count);
    assert.ok(delay >= max * 0.9 && delay <= max);
  }
});
