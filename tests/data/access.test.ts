import { sessionHeaders } from "./session-headers";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import * as session from "../../src/app/api/session/route";
import * as crm from "../../src/app/api/crm/route";
import * as team from "../../src/app/api/team/route";
import * as runway from "../../src/app/api/runway/route";
import * as integrations from "../../src/app/api/integrations/route";
import { digest, newToken, totp } from "../../src/server/credentials";
import { demoStore } from "../../src/server/store";

// Never use an operator's configured root key for a disposable test database.
delete process.env.GROOVY_MASTER_KEY_FILE;

const origin = "http://127.0.0.1:3000";
const routes = { session, crm, team, integrations, runway };
type Resource = keyof typeof routes;
type Grant = { id: string; email: string; role: string; status: string };
type Team = { members: Grant[]; code?: string };

function request(
  resource: Resource,
  cookie = "",
  workspace = "",
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const query = workspace ? "?workspace=" + encodeURIComponent(workspace) : "";
  const method = body === undefined ? "GET" : "POST";
  return routes[resource][method](new Request(origin + "/api/" + resource + query, {
    method, headers: { origin, ...sessionHeaders(cookie), "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  }));
}

async function ok(response: Response, status = 200) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return response.json();
}

async function denied(response: Response, status: number, code?: string) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const error = await response.json();
  assert.deepEqual(Object.keys(error).sort(), ["code", "error"]);
  if (code) assert.equal(error.code, code);
  assert.equal(typeof error.error, "string");
  return error;
}

function cookieOf(response: Response) {
  const set = response.headers.get("set-cookie");
  assert.ok(set && /;\s*HttpOnly/i.test(set));
  assert.ok(/;\s*SameSite=Strict/i.test(set));
  assert.ok(/;\s*Path=\//i.test(set));
  return set.split(";")[0];
}

const prepare = (code: string) => request("session", "", "", { action: "prepare", code });
const register = (email: string, password: string, code: string, otp?: string) =>
  request("session", "", "", { action: "register", email, password, code, otp });
const login = (email: string, password: string, otp?: string) =>
  request("session", "", "", { action: "login", email, password, otp });

test("session credentials and grants are rechecked by the HTTP routes on each request", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "groovy-access-"));
  const code = newToken();
  const env = { GROOVY_DATA_DIR: dir, GROOVY_DEMO_ORIGIN: origin };
  for (const [key, value] of Object.entries(env)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  const store = await demoStore();
  const fixture = (sql: string, params: unknown[] = []) => store.db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE access_user");
    return tx.query(sql, params);
  });
  t.after(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });

  const owner = "owner@example.test";
  const password = newToken();
  const guest = "reader@example.test";
  const guestPassword = newToken();

  await t.test("anonymous requests cannot see client information or create arbitrary accounts", async () => {
    for (const resource of ["crm", "team", "integrations", "runway"] as const) {
      await denied(await request(resource, "", "studio"), 401);
      await denied(await request(resource, "", "studio", { name: "No grant" }), 401);
    }
    await denied(await request("session"), 401);
    for (const api of Object.values(routes)) {
      assert.equal(api.runtime, "nodejs");
      assert.equal(api.dynamic, "force-dynamic");
    }
    const secure = "https://demo.example.test";
    process.env.GROOVY_DEMO_ORIGIN = secure;
    try {
      const signedOut = await session.POST(new Request(secure + "/api/session", {
        method: "POST", headers: { origin: secure, "content-type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      }));
      assert.equal(signedOut.status, 200);
      assert.ok(signedOut.headers.get("set-cookie")?.includes("; Secure"));
    } finally {
      process.env.GROOVY_DEMO_ORIGIN = origin;
    }
    await denied(await request("session", "", "", { action: "prepare", code }, { origin: "https://foreign.example.test" }), 403);
    for (const body of [[], null, "wrong", {}, { action: "unknown" }]) {
      await denied(await request("session", "", "", body), 400);
    }
    await denied(await register(owner, password, newToken()), 400, "INVALID_CODE");
    await denied(await register(owner, password, code), 400, "INVALID_CODE");
    await denied(await login(owner, password), 401);
  });

  await t.test("local setup records must be present and unexpired", async () => {
    await denied(await prepare(code), 400, "INVALID_CODE");
    const writeSetup = (expiresAt: number) => writeFile(join(dir, "setup.json"),
      JSON.stringify({ hash: digest(code), expiresAt }), { mode: 0o600 });
    await writeSetup(Date.now() - 1000);
    await denied(await prepare(code), 400, "INVALID_CODE");
    await writeSetup(Date.now() + 300_000);
    await denied(await register(owner, password, code), 400, "INVALID_CODE");
    await denied(await prepare(newToken()), 400, "INVALID_CODE");
    assert.equal((await ok(await prepare(code))).email, null);
  });

  const setup = await ok(await prepare(code));
  assert.equal(setup.email, null);
  assert.ok(/^[A-Z2-7]{32}$/.test(setup.secret));
  await denied(await register(owner, password, code), 401, "INVALID_TOTP");
  const step = () => Math.floor(Date.now() / 30_000);
  const otp = totp(setup.secret, step());
  const first = await request("session", "", "", { action: "register", email: owner, password, code, otp, sample: true });
  const profile = await ok(first);
  const admin = cookieOf(first);
  const teamChange = async (data: unknown, client = "studio"): Promise<Team> =>
    ok(await request("team", admin, client, data));

  await t.test("protected reads, writes and logout reject stale or absent session tags", async () => {
    const response = await request("session", admin);
    const tag = response.headers.get("x-groovy-session");
    assert.equal(tag, sessionHeaders(admin)["X-Groovy-Session"]);
    assert.notEqual(tag, digest(admin.split("=")[1]));
    assert.equal(response.headers.get("vary"), "Cookie, X-Groovy-Session");
    assert.deepEqual(await ok(response), profile);
    const stale = { "X-Groovy-Session": digest("a different session") };
    for (const resource of ["crm", "team", "integrations", "runway"] as const) {
      await denied(await request(resource, admin, "studio", undefined, stale), 401, "SESSION_CHANGED");
      await denied(await request(resource, admin, "studio", {}, stale), 401, "SESSION_CHANGED");
    }
    const logout = await request("session", admin, "", { action: "logout" }, stale);
    await denied(logout, 401, "SESSION_CHANGED");
    assert.equal(logout.headers.has("set-cookie"), false);
    await denied(await crm.GET(new Request(origin + "/api/crm", { headers: { cookie: admin } })), 401, "SESSION_CHANGED");
    await denied(await request("session", admin + "; " + admin), 401, "AMBIGUOUS_SESSION");
    await denied(await request("session", "groovy_session=invalid"), 401);
    await denied(await request("crm", "", "studio", undefined, { "X-Groovy-Session": tag! }), 401, "UNAUTHENTICATED");
    assert.deepEqual(await ok(await request("session", admin)), profile);
  });

  await t.test("owner setup is single use, a password alone is insufficient and OTPs cannot be replayed", async () => {
    assert.equal(profile.email, owner);
    assert.equal(profile.workspaces.length, 2);
    assert.ok(profile.workspaces.every((w: { role: string }) => w.role === "admin"));
    assert.deepEqual(await ok(await request("session", admin)), profile);
    for (const value of [password, code, admin.split("=")[1], setup.secret]) {
      assert.ok(!JSON.stringify(profile).includes(value));
    }
    await denied(await prepare(code), 400);
    await denied(await register(guest, guestPassword, code, otp), 400);
    await denied(await login(owner, password), 401, "INVALID_TOTP");
    await denied(await login(owner, password, otp), 401, "INVALID_TOTP");
    const second = await login(owner, password, totp(setup.secret, step() + 1));
    assert.deepEqual(await ok(second), profile);
    const other = cookieOf(second);
    assert.ok(other !== admin);
    const fresh = await request("session", other);
    const old = await request("session", admin);
    assert.notEqual(fresh.headers.get("x-groovy-session"), old.headers.get("x-groovy-session"));
    await denied(await request("crm", other, "studio", undefined, {
      "X-Groovy-Session": old.headers.get("x-groovy-session")!,
    }), 401, "SESSION_CHANGED");
    await denied(await request("session", other.split("=")[0] + "=" + newToken()), 401);
    const logout = await request("session", other, "", { action: "logout" });
    assert.equal(logout.status, 200);
    assert.ok(logout.headers.get("set-cookie")?.includes("Max-Age=0"));
    await denied(await request("session", other), 401);
    await denied(await request("crm", other, "studio"), 401);
    assert.deepEqual(await ok(await request("session", admin)), profile);
  });

  await t.test("expired and revoked invitations no longer admit their recipient", async () => {
    const email = "expired@example.test";
    const input = { action: "invite", role: "viewer", email };
    const expired = await teamChange(input);
    assert.ok(expired.code);
    const id = expired.members.find((member) => member.email === email)!.id;
    await fixture("UPDATE iam.membership SET expires_at=now()-interval '1 minute' WHERE id=$1", [id]);
    await denied(await prepare(expired.code), 400, "INVALID_CODE");
    await denied(await register(email, newToken(), expired.code), 400, "INVALID_CODE");
    const replacement = await teamChange(input);
    assert.ok(replacement.code && replacement.code !== expired.code);
    await teamChange({ action: "revoke", id });
    await denied(await prepare(replacement.code), 400, "INVALID_CODE");
  });

  const invite = await teamChange({ action: "invite", email: guest, role: "viewer" });
  const grant = invite.members.find((m) => m.email === guest)!;
  assert.equal(grant.status, "pending");
  assert.ok(invite.code);
  const invitation = invite.code;
  assert.deepEqual(await ok(await prepare(invitation)), { email: guest, secret: null });
  await denied(await register("different@example.test", guestPassword, invitation), 400);
  const later = await teamChange({ action: "invite", email: guest, role: "editor" }, "harbor");
  assert.ok(later.code);
  const joined = await register(guest, guestPassword, invitation);
  const reader = await ok(joined);
  const cookie = cookieOf(joined);

  await t.test("invites bind a specific email once and never confer administrator privileges", async () => {
    assert.equal(reader.email, guest);
    assert.equal(reader.workspaces.length, 1);
    assert.equal(reader.workspaces[0].id, "studio");
    assert.equal(reader.workspaces[0].role, "viewer");
    await denied(await prepare(invitation), 400);
    await denied(await register(guest, newToken(), invitation), 400);
    // A pending second invitation cannot be used to replace a registered password.
    await denied(await register(guest, newToken(), later.code!), 400, "INVALID_CODE");
    const signedIn = await login(guest.toUpperCase(), guestPassword);
    assert.deepEqual(await ok(signedIn), reader);
    const previous = cookieOf(signedIn);
    const refreshed = await request("session", previous, "", { action: "login", email: guest, password: guestPassword });
    assert.deepEqual(await ok(refreshed), reader);
    assert.ok(cookieOf(refreshed) !== previous);
    await denied(await request("session", previous), 401);
    const listed = await ok(await request("team", admin, "studio"));
    assert.ok(!JSON.stringify(listed).includes(invitation));
    const member = listed.members.find((m: Grant) => m.id === grant.id);
    assert.equal(member.status, "active");
  });

  await t.test("a reader cannot widen a grant, infer another client or change a contact", async () => {
    const a = await ok(await request("crm", cookie, "studio"));
    assert.deepEqual(a.workspaces.map((w: { id: string }) => w.id), ["studio"]);
    assert.ok(!JSON.stringify(a).includes("Harbor Dental"));
    const deniedRequest = (res: Resource, workspace: string, data?: unknown) =>
      request(res, cookie, workspace, data).then((r) => denied(r, 403, "ACCESS_DENIED"));
    await deniedRequest("crm", "harbor");
    await deniedRequest("crm", "harbor", { name: "Forbidden" });
    await deniedRequest("crm", "studio", { name: "Forbidden" });
    const { id, version } = a.contacts[0];
    await denied(await crm.PATCH(new Request(origin + "/api/crm?workspace=studio", {
      method: "PATCH", headers: { origin, ...sessionHeaders(cookie), "content-type": "application/json" },
      body: JSON.stringify({ id, version, name: "Forbidden" }),
    })), 403, "ACCESS_DENIED");
    await deniedRequest("team", "studio");
    await deniedRequest("team", "studio", { action: "role", role: "editor", id: grant.id });
    await deniedRequest("integrations", "studio");
    await deniedRequest("integrations", "studio", { provider: "scenario", action: "connect" });
    assert.deepEqual(await ok(await request("crm", cookie, "studio")), a);
  });

  await t.test("database policies independently enforce role, session, workspace and agency boundaries", async () => {
    // Add an agency and an unrelated client in the disposable test cluster.
    await store.db.transaction(async (tx) => {
      await tx.exec(`
        SET LOCAL ROLE NONE;
        INSERT INTO iam.agency VALUES ('secondary','Other agency');
        INSERT INTO crm.workspace VALUES ('other','Other studio');
        INSERT INTO iam.client VALUES ('other','secondary','Other studio',0);
      `);
    });
    const tokenHash = digest(cookie.split("=")[1]);
    await store.db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE app_user");
      await tx.query(`SELECT set_config('app.actor_id',$1,true),set_config('app.session_hash',$2,true),
        set_config('app.tenant_id','studio',true)`, [reader.id, tokenHash]);
      const visible = () => tx.query("SELECT workspace_id FROM crm.workspace");
      assert.deepEqual((await visible()).rows, [{ workspace_id: "studio" }]);
      assert.equal((await tx.query("UPDATE crm.contact SET version=version+1")).affectedRows, 0);
      for (const id of ["harbor", "other"]) {
        await tx.query("SELECT set_config('app.tenant_id',$1,true)", [id]);
        assert.deepEqual((await visible()).rows, []);
      }
      await tx.query("SELECT set_config('app.tenant_id','studio',true),set_config('app.actor_id',$1,true)", [profile.id]);
      assert.deepEqual((await visible()).rows, []);
    });
    assert.deepEqual((await store.db.query("SELECT workspace_id FROM crm.workspace")).rows, []);
    assert.deepEqual(await ok(await request("session", admin)), profile);
  });

  await t.test("editor grants, downgrade, revocation and restoration apply to an existing session", async () => {
    const id = grant.id;
    await teamChange({ action: "role", role: "editor", id });
    const b = await ok(await request("crm", cookie, "studio", { name: "Editor entry" }), 201);
    assert.equal(b.contacts[0].name, "Editor entry");
    await denied(await request("team", cookie, "studio"), 403);
    await denied(await request("integrations", cookie, "studio"), 403);
    await teamChange({ action: "role", role: "viewer", id });
    await denied(await request("crm", cookie, "studio", { name: "Downgraded" }), 403);
    await teamChange({ action: "revoke", id });
    await denied(await request("crm", cookie, "studio"), 403);
    await denied(await request("crm", cookie), 403);
    assert.deepEqual((await ok(await request("session", cookie))).workspaces, []);
    await teamChange({ action: "restore", id });
    assert.equal((await ok(await request("crm", cookie, "studio"))).contacts[0].name, "Editor entry");
    const other = await teamChange({ action: "invite", email: guest, role: "editor" }, "harbor");
    assert.equal(other.code, undefined);
    await teamChange({ action: "revoke", id });
    const visible = await ok(await request("crm", cookie, "harbor"));
    assert.deepEqual(visible.workspaces.map((w: { id: string }) => w.id), ["harbor"]);
    assert.equal((await ok(await request("crm", cookie))).workspaceId, "harbor");
    assert.ok(!JSON.stringify(visible).includes("Editor entry"));
    await denied(await request("crm", cookie, "studio"), 403);
  });

  await t.test("registry calls only affect one client and preserve a safe response", async () => {
    const initial = await ok(await request("integrations", admin, "harbor"));
    const secret = "demo-" + newToken();
    const changed = await ok(await request("integrations", admin, "studio", {
      action: "connect", provider: "scenario", revision: 0,
      config: { project: "demo-campaign" }, credentials: { keyId: "demo-project", secret },
    }));
    assert.equal(changed.find((item: { provider: string }) => item.provider === "scenario").revision, 1);
    assert.ok(!JSON.stringify(changed).includes(secret));
    assert.deepEqual(await ok(await request("integrations", admin, "harbor")), initial);
    await denied(await request("integrations", cookie, "harbor"), 403, "ACCESS_DENIED");
  });

  await t.test(
    "one approved Runway render survives duplicate clicks and ambiguous transport",
    async (t) => {
      const call = (body?: unknown) => request("runway", admin, "studio", body);
      const read = async (body?: unknown) => ok(await call(body));
      const prompt = "Fixture steam rising";
      const quote = { action: "quote", prompt };
      const task = crypto.randomUUID();
      const slot = crypto.randomUUID();
      const secret = newToken();
      const env = {
        GROOVY_RUNWAY_WORKSPACE: "studio",
        GROOVY_RUNWAY_SLOT: slot,
        RUNWAYML_API_SECRET: secret,
      };
      for (const [key, value] of Object.entries(env)) {
        const prior = process.env[key];
        process.env[key] = value;
        t.after(() => {
          if (prior === undefined) delete process.env[key];
          else process.env[key] = prior;
        });
      }
      const calls: string[] = [];
      let outage = false;
      t.mock.method(
        globalThis,
        "fetch",
        async (url: string, init: RequestInit) => {
          calls.push(url);
          if (outage) throw Error("sensitive exception");
          assert.equal(
            new Headers(init.headers).get("Authorization"),
            "Bearer " + secret,
          );
          if (init.method === "POST") {
            assert.deepEqual(JSON.parse(String(init.body)), {
              model: "gen4.5",
              promptText: prompt,
              ratio: "1280:720",
              duration: 5,
            });
            return Response.json({ id: task });
          }
          return Response.json({
            id: task,
            status: "SUCCEEDED",
            output: ["https://private.example.test/secret.mp4"],
          });
        },
      );
      await denied(await request("runway", cookie, "harbor", quote), 403);
      assert.deepEqual(
        await ok(await request("runway", admin, "harbor", quote)),
        { state: "disabled" },
      );
      delete process.env.RUNWAYML_API_SECRET;
      assert.deepEqual(await read(), { state: "disabled" });
      process.env.RUNWAYML_API_SECRET = secret;
      assert.deepEqual(await read(), { state: "available" });
      for (const bad of [
        null,
        { ...quote, prompt: " " },
        { ...quote, prompt: "x".repeat(1001) },
        { ...quote, url: "https://other.invalid" },
      ])
        await denied(await call(bad), 400);
      const permit = async () => {
        const { state, approval, credits, expiresAt } = await read(quote);
        assert.equal(state, "quote");
        assert.equal(credits, 60);
        return {
          action: "submit",
          prompt,
          approval,
          expiresAt,
          approveCredits: credits,
        };
      };
      const grant = await permit();
      await denied(await call({ ...grant, approveCredits: 0 }), 400);
      for (const changes of [
        { prompt: prompt + "!" },
        { expiresAt: 1 },
        { approval: "0".repeat(64) },
      ])
        await denied(await call({ ...grant, ...changes }), 409);
      process.env.GROOVY_RUNWAY_SLOT = crypto.randomUUID();
      await denied(await call(grant), 409);
      process.env.GROOVY_RUNWAY_SLOT = slot;
      assert.deepEqual(calls, []);
      const responses = await Promise.all([call(grant), call(grant)]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
      assert.deepEqual(await read(), { state: "running", task });
      await denied(await call(quote), 409);
      const refresh = { action: "refresh" };
      await denied(await call(refresh), 429);
      const advance = () =>
        store.db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE NONE");
          const {
            rows: [row],
          } = await tx.query<{ task_enc: Uint8Array }>(
            "UPDATE crm.runway_render SET checked_at=now()-interval '10 seconds' WHERE slot=$1 RETURNING task_enc",
            [slot],
          );
          assert.ok(!Buffer.from(row.task_enc).includes(task));
        });
      await advance();
      outage = true;
      await denied(await call(refresh), 502, "RUNWAY_STATUS");
      await advance();
      outage = false;
      assert.deepEqual(await read(refresh), { state: "succeeded", task });
      await denied(await call(refresh), 429);
      assert.deepEqual(calls, [
        "https://api.dev.runwayml.com/v1/text_to_video",
        ...Array(2).fill("https://api.dev.runwayml.com/v1/tasks/" + task),
      ]);
      process.env.GROOVY_RUNWAY_SLOT = crypto.randomUUID();
      outage = true;
      const uncertain = await permit();
      assert.deepEqual(await read(uncertain), { state: "unknown", task: null });
      assert.deepEqual(await read(), { state: "unknown", task: null });
      await denied(await call(uncertain), 409);
      assert.equal(calls.length, 4);
    },
  );

  await t.test("disabled and expired sessions do not authorize even previously permitted contacts", async () => {
    await fixture("UPDATE iam.account SET disabled=true WHERE id=$1", [reader.id]);
    await denied(await request("crm", cookie, "harbor"), 401);
    await denied(await login(guest, guestPassword), 401, "INVALID_LOGIN");
    await fixture("UPDATE iam.account SET disabled=false WHERE id=$1", [reader.id]);
    await store.db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE NONE");
      await tx.query("UPDATE iam.session SET expires_at=now()-interval '1 minute' WHERE user_id=$1", [reader.id]);
    });
    await denied(await request("session", cookie), 401);
    await denied(await request("crm", cookie, "harbor"), 401);
    assert.deepEqual(await ok(await request("session", admin)), profile);
  });

  await t.test("failed sign-ins are throttled per account and a new interval permits fresh attempts", async () => {
    const email = "limited@example.test";
    for (let i = 0; i < 8; i++) {
      await denied(await login(email, newToken()), 401, "INVALID_LOGIN");
    }
    await denied(await login(email, newToken()), 429, "RATE_LIMITED");
    await fixture("UPDATE iam.throttle SET until_at=now()-interval '1 minute'");
    await denied(await login(email, newToken()), 401, "INVALID_LOGIN");
  });

  await t.test("audit entries identify denied requests without storing credentials or client content", async () => {
    const rows = await store.db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE NONE");
      type Entry = { result: string; actor_id: string | null; workspace_id: string | null; request_id: string };
      return (await tx.query<Entry>("SELECT * FROM iam.audit")).rows;
    });
    assert.ok(rows.some((r) => r.actor_id === reader.id && r.result === "ACCESS_DENIED"));
    assert.ok(rows.some((r) => r.actor_id === reader.id && r.workspace_id === "studio"));
    assert.ok(rows.some((r) => r.actor_id === profile.id && r.workspace_id === "studio"));
    assert.ok(rows.every((r) => r.request_id));
    const raw = JSON.stringify(rows);
    for (const value of [owner, guest, password, guestPassword, setup.secret, code, invitation, cookie.split("=")[1], "Editor entry"]) {
      assert.ok(!raw.includes(value));
    }
  });
});
