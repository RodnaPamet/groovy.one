import { randomUUID } from "node:crypto";
import { localDay } from "../../src/server/workday";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerOwner } from "./owner";
import { demoStore } from "../../src/server/store";
import { POST, dynamic, runtime } from "../../src/app/api/workday/route";
import { sessionHeaders } from "./session-headers";
import { newToken } from "../../src/server/credentials";

test("workday assignments, duplicate handoffs and next action history", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "workday-test-"));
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
  ): Promise<{
    replay: boolean;
    zone: string;
    people: Record<string, string>;
    open: { id: string; next: string | null }[];
    tasks: {
      origin: string;
      owner: string | null;
      history: { result: string | null }[];
    }[];
  }> {
    const response = await POST(
      new Request(origin + "/api/workday?workspace=" + workspace, {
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
  const dealId = before.find((c) => c.id === contactId)!.opportunity.id;
  const queue = { action: "queue" };
  const zone = { action: "zone", zone: "America/New_York" };
  assert.equal(
    localDay(zone.zone, new Date("2026-03-08T04:59:59Z")),
    "2026-03-07",
  );
  assert.equal(
    localDay(zone.zone, new Date("2026-03-08T05:00:00Z")),
    "2026-03-08",
  );
  await call({ ...zone, zone: "Fake" }, 400);
  const admin = Object.keys((await call(zone)).people)[0];
  const create = {
    action: "create",
    contactId,
    dealId,
    owner: admin,
    title: "Call prospect",
    origin: randomUUID(),
    due: "2026-07-12",
  };
  let editor = "";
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
    await call(zone, 403, token);
    if (role === "editor") editor = token;
    else await call(create, 403, token);
  }
  const user = Object.keys((await call(queue, 200, editor)).people)[0];
  await call(create, 409, owner, "harbor");
  await call({ ...create, owner: randomUUID() }, 403);
  await call(
    { ...create, contactId: before.find((c) => c.id !== contactId)!.id },
    409,
  );
  assert.equal((await call(create)).replay, false);
  assert.equal((await call(create)).replay, true);
  await call({ ...create, title: "changed" }, 409);
  await call({
    ...create,
    due: null,
    owner: null,
    dealId: null,
    origin: randomUUID(),
  });
  const ref = { origin: create.origin, revision: 1 };
  await call({ ...ref, action: "assign", owner: user }, 403, editor);
  await call({ ...ref, action: "assign", owner: user });
  await call({ ...ref, action: "assign", owner: user }, 409);
  const snooze = { ...ref, action: "snooze", revision: 2, due: "2026-07-13" };
  await call({ ...snooze, due: create.due }, 409);
  await call(snooze, 200, editor);
  const read = async () => {
    const result = await call(queue);
    return result.open.find((d) => d.id === dealId)!.next;
  };
  assert.equal(await read(), ref.origin);
  const next = { origin: randomUUID(), title: "Review", due: "2026-07-14" };
  const finish = {
    ...ref,
    action: "complete",
    revision: 3,
    result: "qualified",
    next,
  };
  await call({ ...finish, next: { ...next, origin: ref.origin } }, 409);
  await call(finish, 200, editor);
  assert.equal(await read(), next.origin);
  await call({ ...ref, action: "reopen", revision: 4 });
  assert.equal(await read(), ref.origin);
  await call({ ...ref, action: "complete", revision: 5, result: "declined" });
  const result = await call(queue);
  assert.equal(result.zone, zone.zone);
  assert.equal(result.tasks.length, 3);
  assert.equal(result.tasks.find((t) => t.origin === next.origin)!.owner, user);
  assert.deepEqual(
    result.tasks
      .find((t) => t.origin === ref.origin)!
      .history.map((h) => h.result)
      .filter(Boolean),
    ["qualified", "declined"],
  );
  assert.equal((await call(queue, 200, owner, "harbor")).tasks.length, 0);

  const { members } = (await store.manage(owner, "studio", "team")) as {
    members: { id: string; email: string }[];
  };
  await store.manage(owner, "studio", "team", {
    action: "revoke",
    id: members.find((m) => m.email === "editor@example.test")!.id,
  });
  await call(
    {
      ...finish,
      origin: next.origin,
      revision: 1,
      next: { ...next, origin: randomUUID() },
    },
    403,
  );
  await call({ ...create, owner: null }, 409);
  await call({ ...create, due: "2026-09-10" }, 409);
  await call({ ...create, dealId: null }, 409);
  await call({ ...create, contactId: randomUUID() }, 409);
  await call({ ...ref, origin: randomUUID(), action: "reopen" }, 409);
  await call({ ...ref, action: "assign", revision: 6, owner: null }, 409);
  await call({ ...create, origin: randomUUID(), due: null, owner: null });
  await call(queue);
});
