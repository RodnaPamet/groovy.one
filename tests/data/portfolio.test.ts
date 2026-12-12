import { sessionHeaders } from "./session-headers";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import * as crm from "../../src/app/api/crm/route";
import * as integrations from "../../src/app/api/integrations/route";
import * as portfolio from "../../src/app/api/portfolio/route";
import * as session from "../../src/app/api/session/route";
import * as team from "../../src/app/api/team/route";
import { digest, newToken } from "../../src/server/credentials";
import { stages } from "../../src/server/fixtures";
import { demoStore } from "../../src/server/store";
import type { Session } from "../../src/server/types";
import { registerOwner } from "./owner";

const origin = "http://127.0.0.1:3000";
const agency = (agencyName: string, clientName: string) => ({
  action: "agency",
  agencyName,
  clientName,
  requestId: randomUUID(),
});
const client = (agencyId: string, clientName: string) => ({
  action: "client",
  agencyId,
  clientName,
  requestId: randomUUID(),
});

function request(path: string, cookie: string, body?: unknown) {
  return new Request(origin + "/api/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...sessionHeaders(cookie), origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function provision(cookie: string, body: unknown) {
  return portfolio.POST(request("portfolio", cookie, body));
}

async function ok(response: Response, status = 200) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return response.json();
}

async function rejected(response: Response, status: number, code?: string) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const error = await response.json();
  assert.deepEqual(Object.keys(error).sort(), ["code", "error"]);
  if (code) assert.equal(error.code, code);
  return error;
}

async function profile(cookie: string): Promise<Session> {
  return ok(await session.GET(request("session", cookie)));
}

test("agency owners can provision isolated clients through the portfolio route", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "groovy-portfolio-"));
  for (const [key, value] of Object.entries({ GROOVY_DATA_DIR: dir, GROOVY_DEMO_ORIGIN: origin })) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  const configuredKey = process.env.GROOVY_MASTER_KEY_FILE;
  delete process.env.GROOVY_MASTER_KEY_FILE;
  t.after(() => {
    if (configuredKey !== undefined) process.env.GROOVY_MASTER_KEY_FILE = configuredKey;
  });
  const store = await demoStore();
  t.after(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });
  // Privileged fixture access is confined to this disposable database. All
  // provisioning, permission checks and CRM reads use actual route handlers.
  const fixture = (sql: string, params: unknown[] = []) =>
    store.db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE NONE");
      return tx.query(sql, params);
    });

  await t.test(
    "initial state exposes no sample data or provisioning endpoint to anonymous users",
    async () => {
      assert.equal(portfolio.runtime, "nodejs");
      assert.equal(portfolio.dynamic, "force-dynamic");
      assert.deepEqual((await fixture("SELECT workspace_id FROM crm.workspace")).rows, []);
      assert.deepEqual((await fixture("SELECT workspace_id FROM crm.contact")).rows, []);
      await rejected(await session.GET(request("session", "")), 401);
      await rejected(await crm.GET(request("crm", "")), 401);
      await rejected(await provision("", agency("Agency", "Client")), 401);
      await rejected(await provision("groovy_session=" + newToken(), client("primary", "Client")), 401);
    },
  );

  const admin = "groovy_session=" + (await registerOwner(store, dir));
  const initial = await profile(admin);
  assert.deepEqual(
    initial.agencies.map((a) => a.id),
    ["primary"],
  );
  assert.ok(initial.workspaces.every((w) => w.agencyId === "primary"));
  const create = (body: unknown) => provision(admin, body);
  const crmAt = (workspaceId: string, cookie = admin) =>
    crm.GET(request("crm?workspace=" + workspaceId, cookie));

  await t.test("request validation rejects foreign origins, unknown fields and invalid names", async () => {
    const command = agency("Blue Ridge", "Studio");
    const foreign = request("portfolio", admin, command);
    foreign.headers.set("origin", "https://other.example.test");
    await rejected(await portfolio.POST(foreign), 403, "ACCESS_DENIED");
    await rejected(await portfolio.POST(request("portfolio", admin)), 405, "METHOD_NOT_ALLOWED");
    await rejected(
      await portfolio.POST(request("portfolio?workspace=studio", admin, command)),
      400,
      "INVALID_WORKSPACE",
    );
    for (const body of [
      null,
      [],
      {},
      { ...command, requestId: "short" },
      { ...command, requestId: undefined },
      { ...command, action: "unknown" },
      { ...command, agencyId: "primary" },
      { ...client("primary", "Studio"), role: "admin" },
      client("", "Client"),
    ]) {
      await rejected(await create(body), 400);
    }
    for (const name of ["", "   ", "a".repeat(81), "A\u0000B", "A\nB"]) {
      await rejected(await create(agency(name, "Client")), 400);
      await rejected(await create(agency("Agency", name)), 400);
      await rejected(await create(client("primary", name)), 400);
    }
    await rejected(await create(client(randomUUID(), "Unknown agency")), 403, "ACCESS_DENIED");
    assert.deepEqual(await profile(admin), initial);
  });

  // Make the initial workspace non-trivial before checking that neither
  // permissions nor simulated provider bindings propagate to another client.
  const guestEmail = "operator@example.test";
  const invitation = await ok(
    await team.POST(
      request("team?workspace=studio", admin, {
        action: "invite",
        email: guestEmail,
        role: "viewer",
      }),
    ),
  );
  const registered = await session.POST(
    request("session", "", {
      action: "register",
      code: invitation.code,
      email: guestEmail,
      password: newToken(),
    }),
  );
  const guest = await ok(registered);
  const guestCookie = registered.headers.get("set-cookie")?.split(";")[0];
  assert.ok(guestCookie);
  const grantId = invitation.members.find((m: { email: string }) => m.email === guestEmail).id;
  await ok(
    await integrations.POST(
      request("integrations?workspace=studio", admin, {
        action: "connect",
        revision: 0,
        provider: "scenario",
        config: { project: "demo-studio" },
        credentials: { keyId: "demo-studio", secret: "demo-" + newToken() },
      }),
    ),
  );

  const command = agency("  Mont   Cafe\u0301  ", "  Lake   Lodge ");
  const [first, second] = await Promise.all([create(command), create(command)]);
  const [created, replay] = first.status === 201 ? [first, second] : [second, first];
  const result = await ok(created, 201);
  const { agencyId, workspaceId } = result;
  assert.ok(agencyId && agencyId !== "primary");
  assert.ok(workspaceId && !initial.workspaces.some((w) => w.id === workspaceId));

  await t.test("concurrent retries create exactly one agency and one workspace", async () => {
    assert.deepEqual(await ok(replay), result);
    assert.deepEqual(await ok(await create(command)), result);
    for (const changed of [
      { ...command, clientName: "Different" },
      { ...command, agencyName: "Other agency" },
      { ...client("primary", "Lake Lodge"), requestId: command.requestId },
    ]) {
      await rejected(await create(changed), 409, "IDEMPOTENCY_CONFLICT");
    }
    const after = await profile(admin);
    assert.equal(after.agencies.length, initial.agencies.length + 1);
    assert.equal(after.workspaces.length, initial.workspaces.length + 1);
    assert.deepEqual(
      after.agencies.find((a) => a.id === agencyId),
      { id: agencyId, name: "Mont Café" },
    );
    const workspace = after.workspaces.find((w) => w.id === workspaceId)!;
    assert.equal(workspace.name, "Lake Lodge");
    assert.equal(workspace.agencyId, agencyId);
    assert.equal(workspace.agency, "Mont Café");
    assert.equal(workspace.role, "admin");
  });

  async function assertEmpty(id: string) {
    const data = await ok(await crmAt(id));
    assert.equal(data.workspaceId, id);
    assert.deepEqual(data.contacts, []);
    assert.equal(data.stages.length, 5);
    assert.deepEqual(data.stages, stages);
    const { members } = await ok(await team.GET(request("team?workspace=" + id, admin)));
    assert.equal(members.length, 1);
    assert.equal(members[0].email, initial.email);
    assert.equal(members[0].role, "admin");
    const providers = await ok(await integrations.GET(request("integrations?workspace=" + id, admin)));
    assert.equal(providers.length, 2);
    for (const integration of providers) {
      assert.equal(integration.state, "disconnected");
      assert.equal(integration.revision, 0);
      assert.equal(integration.target, null);
      assert.deepEqual(integration.history, []);
    }
    await rejected(await crmAt(id, guestCookie), 403, "ACCESS_DENIED");
  }

  await t.test("same names are unique within the appropriate scope and clients start empty", async () => {
    await rejected(await create(agency("Mont Café", "Other client")), 409, "DUPLICATE_NAME");
    await rejected(await create(client(agencyId, "Lake Lodge")), 409, "DUPLICATE_NAME");
    await rejected(await create(client("primary", "Forma Studio")), 409, "DUPLICATE_NAME");
    await assertEmpty(workspaceId);
    const sameName = client("primary", "Lake Lodge");
    const another = await ok(await create(sameName), 201);
    assert.notEqual(another.workspaceId, workspaceId);
    assert.equal(another.agencyId, "primary");
    assert.deepEqual(await ok(await create(sameName)), another);
    await rejected(await create({ ...sameName, agencyId }), 409, "IDEMPOTENCY_CONFLICT");
    await assertEmpty(another.workspaceId);
    const extra = await ok(await create(client(agencyId, "a".repeat(80))), 201);
    assert.equal(extra.agencyId, agencyId);
    await assertEmpty(extra.workspaceId);
    await ok(
      await crm.POST(request("crm?workspace=" + workspaceId, admin, { name: "Private example" })),
      201,
    );
    assert.equal((await ok(await crmAt(workspaceId))).contacts[0].name, "Private example");
    assert.deepEqual((await ok(await crmAt(another.workspaceId))).contacts, []);
  });

  await t.test(
    "viewers and editors cannot provision, replay the owner's command or see other clients",
    async () => {
      const before = await profile(admin);
      for (const role of ["viewer", "editor"]) {
        await ok(
          await team.POST(request("team?workspace=studio", admin, { action: "role", role, id: grantId })),
        );
        const current = await profile(guestCookie);
        assert.deepEqual(current.agencies, []);
        assert.deepEqual(
          current.workspaces.map((w) => w.id),
          ["studio"],
        );
        assert.equal(current.workspaces[0].role, role);
        for (const body of [command, client("primary", "Forbidden"), client(agencyId, "Lake Lodge")]) {
          await rejected(await provision(guestCookie, body), 403, "ACCESS_DENIED");
        }
      }
      assert.deepEqual(await profile(admin), before);
    },
  );

  await t.test(
    "agency owner grants require MFA and are independent of workspace administration",
    async () => {
      await fixture("INSERT INTO iam.agency_member(agency_id,user_id) VALUES ('primary',$1)", [guest.id]);
      await rejected(await provision(guestCookie, client("primary", "Member")), 403, "ACCESS_DENIED");
      await fixture("INSERT INTO iam.agency_owner(agency_id,user_id) VALUES ('primary',$1)", [guest.id]);
      await rejected(await provision(guestCookie, client("primary", "No MFA")), 403, "ACCESS_DENIED");
      await rejected(await provision(guestCookie, agency("No MFA", "Forbidden")), 403, "ACCESS_DENIED");
      await fixture("DELETE FROM iam.agency_owner WHERE agency_id=$1 AND user_id=$2", [agencyId, initial.id]);
      const updated = await profile(admin);
      assert.ok(!updated.agencies.some((a) => a.id === agencyId));
      assert.equal(updated.workspaces.find((w) => w.id === workspaceId)?.role, "admin");
      await rejected(await create(client(agencyId, "No longer owned")), 403, "ACCESS_DENIED");
      await rejected(await create(command), 403, "ACCESS_DENIED");
    },
  );

  await t.test(
    "the provisioning role cannot read contacts or create clients for a foreign agency",
    async () => {
      // Use the authenticated owner after the previous test removed their ownership
      // of agencyId. Their separate workspace admin grant is still active.
      const denied = (sql: string, params: unknown[], agency = agencyId, target = "other-client") =>
        store.db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE provision_user");
          await tx.query(
            `SELECT set_config('app.tenant_id',$1,true), set_config('app.agency_id',$2,true),
        set_config('app.actor_id',$3,true), set_config('app.session_hash',$4,true)`,
            [target, agency, initial.id, digest(admin.split("=")[1])],
          );
          return tx.query(sql, params);
        });
      await assert.rejects(denied("SELECT 1 FROM crm.contact", []), { code: "42501" });
      await assert.rejects(denied("SELECT * FROM crm.workspace_key", []), { code: "42501" });
      await assert.rejects(
        denied(
          "INSERT INTO crm.workspace_key VALUES ($1,'records',1,'local-v1','active',$2)",
          [workspaceId, Buffer.alloc(60)], "primary", workspaceId,
        ),
        { code: "42501" },
      );
      await assert.rejects(denied("INSERT INTO crm.workspace VALUES ($1,$2)", ["other-client", "Foreign"]), {
        code: "42501",
      });
      // Ownership of primary cannot justify adding stages to a pre-existing
      // workspace, even when the actor is also an admin in that workspace.
      await assert.rejects(
        denied(
          "INSERT INTO crm.stage(workspace_id,id,name,position) VALUES ($1,'extra','Extra',99)",
          [workspaceId],
          "primary",
          workspaceId,
        ),
        { code: "42501" },
      );
      assert.deepEqual((await store.db.query("SELECT workspace_id FROM crm.workspace")).rows, []);
    },
  );

  await t.test("a failed stage insert rolls back all provisioning changes and permits a retry", async () => {
    const totals = async () =>
      (
        await fixture(`SELECT
        (SELECT count(*) FROM iam.agency) AS agencies,
        (SELECT count(*) FROM iam.client) AS clients,
        (SELECT count(*) FROM iam.agency_member) AS assignments,
        (SELECT count(*) FROM iam.agency_owner) AS owners,
        (SELECT count(*) FROM iam.portfolio_request) AS receipts,
        (SELECT count(*) FROM iam.membership) AS grants,
        (SELECT count(*) FROM crm.workspace) AS workspaces,
        (SELECT count(*) FROM crm.workspace_key) AS wrapped_keys,
        (SELECT count(*) FROM crm.stage) AS stages`)
      ).rows;
    const before = await totals();
    const retry = agency("New agency", "New client");
    // NOT VALID preserves the existing fixtures but rejects the final new stage.
    await fixture("ALTER TABLE crm.stage ADD CONSTRAINT test_stage_failure CHECK (id <> 'won') NOT VALID");
    try {
      await rejected(await create(retry), 500);
      assert.deepEqual(await totals(), before);
    } finally {
      await fixture("ALTER TABLE crm.stage DROP CONSTRAINT test_stage_failure");
    }
    const recovered = await ok(await create(retry), 201);
    await assertEmpty(recovered.workspaceId);
    assert.deepEqual(await ok(await create(retry)), recovered);
  });
});
