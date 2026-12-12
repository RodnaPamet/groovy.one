import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { digest, newToken, totp } from "../../src/server/credentials";
import { handleCrm } from "../../src/server/http";
import { setupFiles } from "../../src/server/setup";
import { openStore } from "../../src/server/store";
import type { Session } from "../../src/server/types";

const invalidCode = { status: 400, code: "INVALID_CODE" };
const invalidDetails = { status: 400, code: "INVALID_INPUT" };
const denied = { status: 403, code: "ACCESS_DENIED" };

test("operator codes enroll distinct MFA owners without sharing clients or granting access through invitations", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "groovy-onboarding-"));
  const originalKey = process.env.GROOVY_MASTER_KEY_FILE;
  delete process.env.GROOVY_MASTER_KEY_FILE;
  t.after(async () => {
    if (originalKey !== undefined)
      process.env.GROOVY_MASTER_KEY_FILE = originalKey;
    await rm(directory, { force: true, recursive: true });
  });
  const store = await openStore(directory);
  t.after(() => store.close());
  async function issue(kind: keyof typeof setupFiles) {
    const code = newToken();
    await writeFile(
      join(directory, setupFiles[kind]),
      JSON.stringify({
        hash: digest(code),
        expiresAt: Date.now() + 300000,
      }),
      { mode: 0o600 },
    );
    return code;
  }
  const prepare = async (code: string) =>
    (await store.session("", { action: "prepare", code })).data as {
      setup: string;
      secret: string;
    };
  function register(
    code: string,
    secret: string,
    email: string,
    fields: object,
  ) {
    return store.session("", {
      action: "register",
      email,
      password: newToken(),
      code,
      otp: totp(secret, Math.floor(Date.now() / 30000)),
      ...fields,
    });
  }
  const extra = await issue("agency");
  await assert.rejects(prepare(extra), invalidCode);
  const bootstrap = await issue("initial");
  const first = await prepare(bootstrap);
  assert.equal(first.setup, "initial");
  const enroll = (fields: object) =>
    register(bootstrap, first.secret, "primary@example.test", fields);
  const names = {
    agencyName: "  Ridge   Collective ",
    clientName: "  Ridge Cafe\u0301   ",
  };
  await assert.rejects(enroll({}), invalidDetails);
  await assert.rejects(enroll({ ...names, sample: true }), invalidDetails);
  await assert.rejects(enroll({ ...names, clientName: "\n" }), invalidDetails);
  // A failed request must leave the code, pending TOTP and email reusable.
  assert.deepEqual(await prepare(bootstrap), first);
  const admin = await enroll(names);
  const initial = admin.data as Session;
  assert.ok(admin.token);
  assert.deepEqual(initial.agencies, [
    { id: "primary", name: "Ridge Collective" },
  ]);
  assert.equal(initial.workspaces.length, 1);
  const id = initial.workspaces[0].id;
  assert.equal(initial.workspaces[0].name, "Ridge Café");
  const crm = await store.execute(admin.token, id, "GET");
  assert.deepEqual(crm.contacts, []);
  assert.equal(crm.stages.length, 5);
  await assert.rejects(store.execute(admin.token, "studio", "GET"), denied);
  await assert.rejects(prepare(bootstrap), invalidCode);
  await assert.rejects(prepare(await issue("initial")), invalidCode);
  await store.execute(admin.token, id, "POST", { name: "Fictional customer" });

  await t.test(
    "a replaced agency code fails even after preparing the authenticator",
    async () => {
      const pending = await prepare(extra);
      assert.equal(pending.setup, "agency");
      await issue("agency");
      await assert.rejects(
        register(extra, pending.secret, "rotated@example.test", names),
        invalidCode,
      );
    },
  );

  const code = await issue("agency");
  const { setup, secret } = await prepare(code);
  assert.equal(setup, "agency");
  assert.notEqual(secret, first.secret);
  const another = (fields: object) =>
    register(code, secret, "another@example.test", fields);
  await assert.rejects(another({ sample: true }), invalidDetails);
  await assert.rejects(
    another({ agencyName: "Only one field" }),
    invalidDetails,
  );
  await assert.rejects(
    register(code, secret, initial.email, names),
    invalidCode,
  );
  // Matching display names in different owners' portfolios must never link them.
  const results = await Promise.allSettled([another(names), another(names)]);
  const success = results.find((result) => result.status === "fulfilled");
  const failure = results.find((result) => result.status === "rejected");
  assert.ok(success?.value.token);
  assert.equal(failure?.reason.code, "INVALID_CODE");
  const second = success.value.data as Session;
  const secondToken = success.value.token;
  assert.equal(second.agencies.length, 1);
  assert.notEqual(second.agencies[0].id, "primary");
  assert.equal(second.workspaces.length, 1);
  const secondId = second.workspaces[0].id;
  assert.notEqual(id, secondId);
  assert.deepEqual(
    (await store.execute(secondToken, secondId, "GET")).contacts,
    [],
  );
  await assert.rejects(store.execute(secondToken, id, "GET"), denied);
  await assert.rejects(store.execute(admin.token, secondId, "GET"), denied);
  await assert.rejects(
    store.provision(secondToken, {
      action: "client",
      requestId: randomUUID(),
      agencyId: "primary",
      clientName: "Foreign",
    }),
    denied,
  );
  await assert.rejects(prepare(code), invalidCode);
  assert.deepEqual((await store.session(admin.token)).data, initial);

  const email = "invited@example.test";
  const invite = (await store.manage(admin.token, id, "team", {
    action: "invite",
    role: "editor",
    email,
  })) as { code: string };
  const joinTeam = (fields: object) =>
    store.session("", {
      action: "register",
      password: newToken(),
      email,
      code: invite.code,
      ...fields,
    });
  for (const fields of [
    { sample: true },
    { agencyName: "Mine" },
    { clientName: "Mine" },
  ])
    await assert.rejects(joinTeam(fields), invalidDetails);
  const member = (await joinTeam({})).data as Session;
  assert.deepEqual(member.agencies, []);
  assert.deepEqual(
    member.workspaces.map((w) => w.id),
    [id],
  );

  const command = {
    action: "agency",
    requestId: randomUUID(),
    agencyName: "More",
    clientName: "One",
  };
  const created = await store.provision(admin.token, command);
  await store.db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE NONE");
    await tx.query("DELETE FROM iam.agency_owner WHERE agency_id=$1", [
      created.agencyId,
    ]);
  });
  await assert.rejects(store.provision(admin.token, command), denied);
  const reused = await store.provision(secondToken, command);
  assert.notEqual(reused.agencyId, created.agencyId);
  const normalized = await store.provision(secondToken, {
    ...command,
    clientName: "  One ",
  });
  assert.equal(normalized.replay, true);
  assert.equal(normalized.workspaceId, reused.workspaceId);
  await assert.rejects(
    store.provision(secondToken, {
      ...command,
      requestId: randomUUID(),
      agencyName: "mORE",
    }),
    { code: "DUPLICATE_NAME" },
  );

  const origin = "http://127.0.0.1:3000";
  const route = async (method: string, query = "") =>
    handleCrm(
      new Request(origin + "/api/portfolio" + query, {
        method,
        headers: { origin },
      }),
      async () => store,
      "portfolio",
    );
  assert.equal((await route("GET")).status, 405);
  assert.equal((await route("POST", "?workspace=any")).status, 400);
});
