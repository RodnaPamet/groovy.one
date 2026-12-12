import { sessionHeaders } from "./session-headers";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { POST, dynamic, runtime } from "../../src/app/api/support/route";
import { registerOwner } from "./owner";
import { newToken, totp } from "../../src/server/credentials";
import { profile } from "../../src/server/identity";
import { workspaceCrypto } from "../../src/server/protection";
import { demoStore } from "../../src/server/store";
import { loadKey } from "../../src/server/key-source";
import { supportRequest } from "../../src/server/support";
import type {
  SupportGrant,
  SupportView,
  Session,
} from "../../src/server/types";

test("dedicated MFA operators can inspect only a live owner-approved client", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "groovy-support-"));
  delete process.env.GROOVY_MASTER_KEY_FILE;
  delete process.env.GROOVY_APP_URL;
  delete process.env.GROOVY_IDENTITY_URL;
  process.env.GROOVY_DATA_DIR = dir;
  const store = await demoStore(),
    db = store.db;
  t.after(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const admin = (sql: string) =>
    db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE NONE");
      return tx.query(sql);
    });
  const owner = await registerOwner(store, dir);
  const email = "operator@example.test";
  const code = execFileSync(
    process.execPath,
    ["--import", "tsx", "scripts/setup.mts", "--support"],
    { encoding: "utf8" },
  ).split("\n")[1];
  const { data } = await store.session("", { action: "prepare", code });
  const { secret, setup } = data as { secret: string; setup: string };
  assert.equal(setup, "support");
  const input = { action: "register", email, password: newToken(), code };
  await assert.rejects(store.session("", { ...input, sample: true }), {
    status: 400,
  });
  await assert.rejects(store.session("", input));
  const operator = await store.session("", {
    ...input,
    otp: totp(secret, Math.floor(Date.now() / 30000)),
  });
  const token = operator.token!;
  const user = operator.data as Session;
  assert.ok(user.support);
  assert.deepEqual(user.workspaces, []);
  assert.deepEqual(user.agencies, []);
  await assert.rejects(store.session("", { action: "prepare", code }), {
    code: "INVALID_CODE",
  });
  const another = await store.session("", {
    action: "login",
    email,
    password: input.password,
    otp: totp(secret, Math.floor(Date.now() / 30000) + 1),
  });
  assert.ok(another.token);
  const support = (cmd: object, session = owner) => store.support(session, cmd);
  const approve = {
    action: "approve",
    workspace: "studio",
    email,
    reason: "Case 18",
  };
  const denied = { status: 403 };
  const inbox = () =>
    support({ action: "inbox" }, token) as Promise<SupportGrant[]>;
  assert.deepEqual(await inbox(), []);
  const invitation = (await store.manage(owner, "studio", "team", {
    action: "invite",
    email: "viewer@example.test",
    role: "viewer",
  })) as { code: string };
  const viewer = await store.session("", {
    action: "register",
    email: "viewer@example.test",
    password: newToken(),
    code: invitation.code,
  });
  await assert.rejects(support(approve, viewer.token!), denied);
  await assert.rejects(support({ ...approve, reason: "ticket\u0000number" }), {
    status: 400,
  });
  await assert.rejects(support({ ...approve, minutes: 121 }), { status: 400 });
  await assert.rejects(support({ ...approve, minutes: 0 }), { status: 400 });
  await assert.rejects(support({ ...approve, reason: " " }), { status: 400 });
  await assert.rejects(support({ ...approve, email: "owner@example.test" }), {
    code: "INVALID_OPERATOR",
  });
  await assert.rejects(support({ ...approve, workspace: "foreign" }), denied);
  await assert.rejects(support(approve, token), denied);
  await assert.rejects(support({ action: "inbox" }), denied);
  await assert.rejects(
    store.manage(owner, "studio", "team", {
      action: "invite",
      email,
      role: "viewer",
    }),
    { status: 409 },
  );
  await assert.rejects(
    store.staff(owner, {
      action: "add",
      agencyId: "primary",
      email,
      assignments: [{ workspaceId: "studio", role: "viewer" }],
    }),
    { status: 409 },
  );
  assert.equal(runtime, "nodejs");
  assert.equal(dynamic, "force-dynamic");
  const origin = "http://127.0.0.1:3000";
  const response = await POST(
    new Request(origin + "/api/support", {
      method: "POST",
      headers: {
        origin,
        ...sessionHeaders("groovy_session=" + owner),
        "content-type": "application/json",
      },
      body: JSON.stringify(approve),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const [grant] = (await response.json()) as SupportGrant[];
  assert.ok(Math.abs(Date.parse(grant.expires) - Date.now() - 1800000) < 10000);
  assert.deepEqual(await inbox(), [grant]);
  await assert.rejects(support(approve), { status: 409 });
  assert.deepEqual(await support({ action: "list", workspace: "harbor" }), []);
  const read = { action: "read", id: grant.id };
  await assert.rejects(support({ ...read, workspace: "harbor" }, token), {
    status: 400,
  });
  const [view, view2] = (await Promise.all([
    support(read, token),
    support(read, another.token),
  ])) as SupportView[];
  assert.deepEqual(view.contacts, view2.contacts);
  assert.equal(view.contacts.length, 20);
  assert.equal(view.contacts[0].opportunity.stageId, "new");
  for (const method of ["GET", "POST", "PATCH"] as const)
    await assert.rejects(store.execute(token, "studio", method), denied);
  for (const area of ["team", "jobs", "integrations"] as const)
    await assert.rejects(store.manage(token, "studio", area), denied);
  const key = await loadKey(dir);
  const identity = workspaceCrypto(key, "groovy.identity.v1");
  for (const sql of [
    "UPDATE crm.contact SET version=version+1",
    "SELECT * FROM crm.integration",
    "SELECT * FROM iam.session",
  ]) {
    await assert.rejects(
      db.transaction(async (tx) => {
        await profile(tx, identity, token);
        await tx.query(
          "SELECT set_config('app.tenant_id','studio',true),set_config('app.request_id',$1,true),set_config('app.support_id',$2,true)",
          [randomUUID(), grant.id],
        );
        await tx.exec("SET LOCAL ROLE support_viewer");
        assert.equal(
          (await tx.query("SELECT * FROM crm.contact")).rows.length,
          20,
        );
        assert.deepEqual(
          (await tx.query("SELECT workspace_id,purpose FROM crm.workspace_key")).rows,
          [{ workspace_id: "studio", purpose: "records" }],
        );
        await tx.query("SELECT set_config('app.tenant_id','harbor',true)");
        assert.equal(
          (await tx.query("SELECT * FROM crm.contact")).rows.length,
          0,
        );
        await tx.query(sql);
      }),
      { code: "42501" },
    );
  }
  const actualOwner = (await store.session(owner)).data as Session;
  await assert.rejects(
    db.transaction(async (tx) => {
      await profile(tx, identity, viewer.token!);
      return supportRequest(tx, key, actualOwner, randomUUID(), {
        action: "list",
        workspace: "studio",
      });
    }),
    denied,
  );
  await assert.rejects(
    db.transaction(async (tx) => {
      await profile(tx, identity, owner);
      return supportRequest(
        tx,
        key,
        { ...actualOwner, agencies: [] },
        randomUUID(),
        { action: "list", workspace: "studio" },
      );
    }),
    denied,
  );
  const revoke = { action: "revoke", workspace: "studio", id: grant.id };
  await assert.rejects(support({ ...revoke, workspace: "harbor" }), denied);
  assert.deepEqual(await support(revoke), []);
  await assert.rejects(support(read, token), denied);
  await assert.rejects(support(read, another.token), denied);
  const [second] = (await support({
    ...approve,
    minutes: 120,
  })) as SupportGrant[];
  const expire =
    "UPDATE iam.support_grant SET created_at=now()-interval '31 minutes',expires_at=now()-interval '1 minute' WHERE revoked_at IS NULL";
  // Simulate expiry after the grant is resolved but before releasing the snapshot.
  await assert.rejects(
    db.transaction(async (tx) => {
      await profile(tx, identity, token);
      const wrapper = {
        query: tx.query.bind(tx),
        exec: async (sql: string) => {
          if (sql === "SET LOCAL ROLE support_viewer") {
            await tx.exec("SET LOCAL ROLE NONE");
            await tx.exec(expire);
          }
          return tx.exec(sql);
        },
      };
      return supportRequest(wrapper, key, user, randomUUID(), {
        action: "read",
        id: second.id,
      });
    }),
    denied,
  );
  await admin(expire);
  await assert.rejects(
    support({ action: "read", id: second.id }, token),
    denied,
  );
  assert.deepEqual(await inbox(), []);
  const audit = await admin(
    "SELECT * FROM iam.audit WHERE action LIKE 'support.%'",
  );
  for (const name of ["support.approve", "support.read", "support.revoke"])
    assert.ok(
      audit.rows.some((r) => r.action === name && r.support_id === grant.id),
    );
  assert.ok(audit.rows.some((r) => r.result === "ACCESS_DENIED"));
  const storage = JSON.stringify([
    audit.rows,
    (await admin("SELECT * FROM iam.support_grant")).rows,
  ]);
  for (const secret of [token, email, approve.reason, code])
    assert.ok(!storage.includes(secret));
});
