import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { digest } from "../../src/server/credentials";
import { workspaceCrypto } from "../../src/server/protection";
import { team } from "../../src/server/team";

test("workspace grants, invitation codes and immutable administrator access", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readFile("db/001-crm.sql", "utf8"));
  await db.exec("INSERT INTO crm.workspace VALUES ('studio','Studio'), ('harbor','Harbor')");
  await db.exec(await readFile("db/002-access.sql", "utf8"));
  for (const file of [
    "003-integrations.sql", "004-portfolio.sql", "005-staff.sql",
    "006-pools.sql", "007-outbox.sql", "008-support.sql",
  ]) await db.exec(await readFile("db/" + file, "utf8"));
  const crypto = workspaceCrypto(randomBytes(32), "identity");
  const ownerEmail = "owner@example.test";
  const ownerGrant = randomUUID();

  async function account(email: string, disabled = false) {
    const id = randomUUID();
    await db.query(
      `INSERT INTO iam.account
      (id, email_index, email_enc, pass_hash, disabled) VALUES ($1, $2, $3, $4, $5)`,
      [id, crypto.emailIndex(email), crypto.seal(id, "account.email", email), "fixture", disabled],
    );
    return id;
  }
  const actor = await account(ownerEmail);
  await db.query(
    `INSERT INTO iam.membership
    (id, workspace_id, user_id, email_enc, email_index, role, created_by)
    VALUES ($1, 'studio', $2, $3, $4, 'admin', $2)`,
    [
      ownerGrant,
      actor,
      crypto.seal(ownerGrant, "membership.email", ownerEmail),
      crypto.emailIndex(ownerEmail),
    ],
  );
  const request = (body?: unknown, workspaceId = "studio") =>
    db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE access_user");
      return team(tx, crypto, workspaceId, actor, body);
    });

  const original = { members: [{ id: ownerGrant, email: ownerEmail, role: "admin", status: "active" }] };
  assert.deepEqual(await request(), original);
  assert.deepEqual(await request(undefined, "harbor"), { members: [] });
  const email = "member@example.test";
  const invite = { action: "invite", email, role: "viewer" };
  await t.test("malformed, privileged and foreign changes leave the team untouched", async () => {
    for (const body of [
      null,
      true,
      0,
      [],
      {},
      { action: "remove" },
      { action: "revoke", id: "invalid" },
      { ...invite, email: "broken" },
      { ...invite, role: "admin" },
      { ...invite, actorId: actor },
      { action: "role", id: ownerGrant, role: "admin" },
      { action: "restore", id: ownerGrant, role: "editor" },
    ]) {
      await assert.rejects(request(body), { status: 400, code: "INVALID_INPUT" });
    }
    for (const body of [
      { ...invite, email: ownerEmail },
      { action: "revoke", id: ownerGrant },
      { action: "role", id: ownerGrant, role: "viewer" },
      { action: "restore", id: ownerGrant },
    ]) {
      await assert.rejects(request(body), { status: 403, code: "ADMIN_FIXED" });
    }
    await assert.rejects(request({ action: "revoke", id: ownerGrant }, "harbor"), {
      status: 404,
      code: "MEMBER_NOT_FOUND",
    });
    await assert.rejects(request({ action: "role", id: randomUUID(), role: "editor" }), { status: 404 });
    assert.deepEqual(await request(), original);
  });

  await t.test("pending invitations expire, rotate and revoke without exposing private values", async () => {
    const first = await request({ ...invite, email: "   Member@EXAMPLE.TEST  " });
    assert.match(first.code!, /^[a-zA-Z0-9_-]{43}$/);
    const id = first.members[1].id;
    assert.deepEqual(first.members[1], { id, email, role: "viewer", status: "pending" });
    const state = async () =>
      (
        await db.query<{
          email_enc: Uint8Array;
          invite_hash: string | null;
          lifetime: string;
          created_by: string;
        }>(
          `SELECT email_enc, invite_hash, EXTRACT(EPOCH FROM expires_at - created_at) AS lifetime, created_by
       FROM iam.membership WHERE id=$1`,
          [id],
        )
      ).rows[0];
    const stored = await state();
    assert.equal(stored.created_by, actor);
    assert.equal(Number(stored.lifetime), 86400);
    assert.equal(stored.invite_hash, digest(first.code!));
    assert.ok(!Buffer.from(stored.email_enc).includes(email));
    assert.deepEqual(await request(), { members: first.members });
    assert.deepEqual(await request(undefined, "harbor"), { members: [] });
    await assert.rejects(request({ action: "role", id, role: "editor" }), { code: "MEMBER_INACTIVE" });
    await assert.rejects(request({ action: "restore", id }), { code: "NOT_REVOKED" });

    const replaced = await request({ ...invite, role: "editor" });
    assert.notEqual(replaced.code, first.code);
    assert.equal((await state()).invite_hash, digest(replaced.code!));
    assert.deepEqual(replaced.members[1], { id, email, role: "editor", status: "pending" });
    await db.query("UPDATE iam.membership SET expires_at = now() WHERE id = $1", [id]);
    assert.equal((await request()).members[1].status, "expired");
    const fresh = await request(invite);
    assert.equal(fresh.members[1].status, "pending");
    assert.notEqual(fresh.code, replaced.code);
    const revoked = await request({ action: "revoke", id });
    assert.equal(revoked.members[1].status, "revoked");
    assert.equal((await state()).invite_hash, null);
    await assert.rejects(request(invite), { code: "ALREADY_MEMBER" });
    const restored = await request({ action: "restore", id });
    assert.deepEqual(restored.members, first.members);
    assert.notEqual(restored.code, fresh.code);
    assert.equal((await state()).invite_hash, digest(restored.code!));
  });

  await t.test(
    "existing identities keep independent grants without receiving a registration code",
    async () => {
      const accountId = await account(email);
      const linked = await request(invite);
      const id = linked.members[1].id;
      assert.equal(linked.code, undefined);
      assert.deepEqual(linked.members[1], { id, email, role: "viewer", status: "active" });
      assert.deepEqual(
        (await db.query("SELECT user_id, invite_hash, expires_at FROM iam.membership WHERE id=$1", [id]))
          .rows,
        [{ user_id: accountId, invite_hash: null, expires_at: null }],
      );
      await assert.rejects(request(invite), { code: "ALREADY_MEMBER" });
      const other = await request(invite, "harbor");
      assert.equal(other.code, undefined);
      assert.notEqual(other.members[0].id, id);
      assert.equal(other.members[0].status, "active");

      const changed = await request({ action: "role", id, role: "editor" });
      assert.deepEqual(changed.members[1], { id, email, role: "editor", status: "active" });
      assert.equal((await request({ action: "revoke", id })).members[1].status, "revoked");
      assert.deepEqual(await request(undefined, "harbor"), other);
      await db.query("UPDATE iam.account SET email_index = $2 WHERE id = $1", [
        accountId,
        crypto.emailIndex("changed@example.test"),
      ]);
      await assert.rejects(request({ action: "restore", id }), { code: "IDENTITY_CHANGED" });
      await db.query("UPDATE iam.account SET email_index = $2, disabled = true WHERE id = $1", [
        accountId,
        crypto.emailIndex(email),
      ]);
      await assert.rejects(request({ action: "restore", id }), { code: "ACCOUNT_DISABLED" });
      await db.query("UPDATE iam.account SET disabled = false WHERE id = $1", [accountId]);
      assert.deepEqual(await request({ action: "restore", id }), changed);
      assert.deepEqual(await request(undefined, "harbor"), other);
    },
  );
});
