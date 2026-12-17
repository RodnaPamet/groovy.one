import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerOwner } from "./owner";
import { demoStore, inWorkspace } from "../../src/server/store";
import { POST, dynamic, runtime } from "../../src/app/api/pipelines/route";
import { sessionHeaders } from "./session-headers";
import { newToken } from "../../src/server/credentials";

test("independent deals, scoped stage retirement and append-only visits", async (t) => {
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
  ): Promise<{
    id: string;
    version: number;
    moved: number;
    stages: { name: string; pipeline: string; id: string }[];
    deals: {
      id: string;
      version: number;
      status: string;
      expectedClose: string;
      amountMinor: number;
      probability: number;
      lossReason: string;
    }[];
  }> {
    const response = await POST(
      new Request(origin + "/api/pipelines?workspace=" + workspace, {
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
  const contactId = before.find((c) => c.opportunity.stageId === "new")!.id;
  const read = { action: "list", contactId };
  const create = { action: "createPipeline", name: "Renewals" };
  await call(read, 404, owner, "harbor");
  await call({ ...create, ownerId: contactId }, 400);
  for (const role of ["viewer", "editor"]) {
    const email = role + "@example.test";
    const { code } = (await store.manage(owner, "studio", "team", {
      action: "invite",
      role,
      email,
    })) as { code: string };
    const { token } = await store.session("", {
      action: "register",
      email,
      code,
      password: newToken(),
    });
    assert.ok(token);
    await call(read, 200, token);
    assert.equal(
      (await call({ action: "board" }, 200, token)).deals.length,
      before.length,
    );
    await call(create, 403, token);
  }
  await call(create);
  await call(create, 409);
  const {
    stages,
    deals: [first],
  } = await call(read);
  const [a, b, won, lost] = stages
    .filter((s) => s.pipeline === "Renewals")
    .map((s) => s.id);
  const deal = {
    action: "createDeal",
    contactId,
    title: "Second deal",
    amountMinor: 12345,
    currency: "KWD",
    probability: 72,
    expectedClose: "2028-02-29",
    stageId: a,
  };
  await call({ ...deal, amountMinor: 0.1 }, 400);
  await call({ ...deal, stageId: won }, 409);
  const { id } = await call(deal);
  await call({ ...deal, expectedClose: undefined, stageId: "new" });
  const retire = { action: "retire", stageId: a };
  await call(retire, 409);
  await call({ ...retire, replacementId: "qualified" }, 409);
  await call({ ...retire, stageId: "new" }, 409);
  assert.equal((await call({ ...retire, replacementId: b })).moved, 1);
  await call(deal, 404);
  const move = { action: "move", id, version: 2, stageId: won };
  await call({ ...move, id: contactId }, 404);
  await call({ ...move, stageId: "won" }, 409);
  await call({ ...move, stageId: b }, 409);
  await call({ ...move, stageId: lost }, 409);
  await call(move);
  await call(move, 409);
  const results = (await call(read)).deals;
  assert.equal(
    (await call({ action: "board" })).deals.length,
    before.length + 2,
  );
  assert.ok(
    !(await call({ action: "board" }, 200, owner, "harbor")).deals.some(
      (d) => d.id === id,
    ),
  );
  assert.deepEqual(results[0], first);
  const second = results.find((d) => d.id === id)!;
  assert.equal(second.status, "won");
  assert.equal(second.expectedClose, deal.expectedClose);
  assert.equal(second.probability, 100);
  assert.equal(second.amountMinor, 12345);
  assert.deepEqual(await list(), before);
  await call({ ...move, version: 3, stageId: lost, lossReason: "price" });
  const closed = (await call(read)).deals.find((d) => d.id === id)!;
  assert.equal(closed.lossReason, "price");
  assert.equal(closed.probability, 0);
  await call({ ...move, id: first.id, version: first.version, stageId: "won" });
  assert.equal((await call(read)).deals[0].status, "won");
  const history = await inWorkspace(db, owner, "studio", (tx) =>
    tx.query(
      "SELECT previous_version,actor_id FROM crm.stage_change WHERE opportunity_id=$1 ORDER BY version",
      [id],
    ),
  );
  assert.deepEqual(
    history.rows.map((r) => r.previous_version),
    [0, 1, 2, 3],
  );
  assert.ok(history.rows.every((r) => r.actor_id));
  await assert.rejects(
    inWorkspace(db, owner, "studio", (tx) =>
      tx.query("DELETE FROM crm.stage_change"),
    ),
    { code: "42501" },
  );
});
