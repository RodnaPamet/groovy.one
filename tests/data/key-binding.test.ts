import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  hashPassword,
  newSecret,
  newToken,
  totp,
} from "../../src/server/credentials";
import { crmRepository } from "../../src/server/crm";
import { verifyKey } from "../../src/server/key-binding";
import { workspaceCrypto } from "../../src/server/protection";
import { openStore } from "../../src/server/store";
import type { Session } from "../../src/server/types";

const mismatch = /Master key verification failed/;

test("fresh bindings are salted, stable, and never replaced on a bad key or damaged record", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE SCHEMA iam;
    CREATE TABLE iam.key_binding(singleton boolean PRIMARY KEY DEFAULT true, salt bytea, verifier bytea);
    CREATE TABLE iam.account(id text PRIMARY KEY, email_enc bytea);
    CREATE SCHEMA crm;
    CREATE TABLE crm.contact(workspace_id text, id text PRIMARY KEY, name_enc bytea);
  `);
  const key = randomBytes(32);
  const check = (candidate = key) =>
    db.transaction((tx) => verifyKey(tx, candidate));
  const read = async () =>
    (
      await db.query<{ salt: Uint8Array; verifier: Uint8Array }>(
        "SELECT salt, verifier FROM iam.key_binding",
      )
    ).rows;
  await assert.rejects(check(randomBytes(31)), mismatch);
  assert.deepEqual(await read(), []);
  await check();
  const [first] = await read();
  assert.equal(first.salt.length, 32);
  const expected = createHmac("sha256", key)
    .update("groovy.one/key-binding/v1\0")
    .update(first.salt)
    .digest();
  assert.deepEqual(Buffer.from(first.verifier), expected);
  await check();
  await assert.rejects(check(randomBytes(32)), mismatch);
  assert.deepEqual(await read(), [first]);
  for (const [salt, verifier] of [
    [randomBytes(31), first.verifier],
    [first.salt, randomBytes(33)],
    [first.salt, randomBytes(32)],
    [randomBytes(32), first.verifier],
  ]) {
    await db.query("UPDATE iam.key_binding SET salt=$1, verifier=$2", [
      salt,
      verifier,
    ]);
    const damaged = await read();
    await assert.rejects(check(), mismatch);
    assert.deepEqual(await read(), damaged);
  }
  await db.exec("TRUNCATE iam.key_binding");
  const email = workspaceCrypto(key, "groovy.identity.v1").seal(
    "owner",
    "account.email",
    "admin@example.test",
  );
  await db.query("INSERT INTO iam.account VALUES ('owner',$1)", [email]);
  await assert.rejects(check(randomBytes(32)), mismatch);
  // A valid account sample must not mask a mismatched contact encryption context.
  const other = workspaceCrypto(randomBytes(32), "studio").seal(
    "client",
    "contact.name",
    "Example",
  );
  await db.query("INSERT INTO crm.contact VALUES ('studio','client',$1)", [
    other,
  ]);
  await assert.rejects(check(), mismatch);
  assert.deepEqual(await read(), []);
  await db.exec("TRUNCATE crm.contact");
  await check();
  const [second] = await read();
  assert.notDeepEqual(second.salt, first.salt);
  assert.notDeepEqual(second.verifier, first.verifier);
});

test("003 MFA owner upgrades to a bound external root, refuses a replacement and reopens after restoration", async (t) => {
  const parent = await mkdtemp(
    join(await realpath(tmpdir()), "groovy-external-upgrade-"),
  );
  const directory = join(parent, "store");
  const external = join(parent, "root.bin");
  const previous = process.env.GROOVY_MASTER_KEY_FILE;
  t.after(async () => {
    if (previous === undefined) delete process.env.GROOVY_MASTER_KEY_FILE;
    else process.env.GROOVY_MASTER_KEY_FILE = previous;
    await rm(parent, { recursive: true, force: true });
  });
  await mkdir(directory);
  process.env.GROOVY_MASTER_KEY_FILE = external;
  const key = randomBytes(32);
  const legacy = new PGlite(join(directory, "pgdata"));
  const account = randomUUID();
  const membership = randomUUID();
  const email = "prior-admin@example.test";
  const identity = workspaceCrypto(key, "groovy.identity.v1");
  const secret = newSecret();
  const password = newToken();
  try {
    await legacy.exec(await readFile("db/001-crm.sql", "utf8"));
    await legacy.exec(`
      INSERT INTO crm.workspace VALUES ('studio','Existing client');
      INSERT INTO crm.stage VALUES ('studio','new','New lead',0);
    `);
    await legacy.transaction(async (tx) => {
      await crmRepository(tx, "studio", workspaceCrypto(key, "studio")).save({
        name: "Original contact",
      });
    });
    for (const file of ["002-access.sql", "003-integrations.sql"]) {
      await legacy.exec(await readFile(join("db", file), "utf8"));
    }
    await legacy.query(
      `
      INSERT INTO iam.account(id,email_enc,email_index,pass_hash,totp_enc)
      VALUES ($1,$2,$3,$4,$5)`,
      [
        account,
        identity.seal(account, "account.email", email),
        identity.emailIndex(email),
        await hashPassword(password),
        identity.seal(account, "account.totp", secret),
      ],
    );
    await legacy.query("INSERT INTO iam.agency_member VALUES ('primary',$1)", [
      account,
    ]);
    await legacy.query(
      `
      INSERT INTO iam.membership(id,workspace_id,user_id,email_enc,email_index,role,created_by)
      VALUES ($1,'studio',$2,$3,$4,'admin',$2)`,
      [
        membership,
        account,
        identity.seal(membership, "membership.email", email),
        identity.emailIndex(email),
      ],
    );
  } finally {
    await legacy.close();
  }

  // First upgrade with the wrong external file cannot bind the installation.
  await writeFile(external, randomBytes(32), { mode: 0o600 });
  await assert.rejects(openStore(directory), mismatch);
  await writeFile(external, key);
  const upgraded = await openStore(directory);
  let token: string;
  try {
    const login = { action: "login", email, password };
    await assert.rejects(upgraded.session("", login), { code: "INVALID_TOTP" });
    const session = await upgraded.session("", {
      ...login,
      otp: totp(secret, Math.floor(Date.now() / 30_000)),
    });
    assert.ok(session.token);
    token = session.token;
    const profile = session.data as Session;
    assert.equal(profile.id, account);
    assert.equal(profile.email, email);
    assert.deepEqual(
      profile.agencies.map((agency) => agency.id),
      ["primary"],
    );
    assert.equal(profile.workspaces[0].role, "admin");
    await assert.rejects(upgraded.db.query("SELECT * FROM iam.key_binding"), {
      code: "42501",
    });
    const rows = await upgraded.db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE NONE");
      return tx.query("SELECT singleton FROM iam.key_binding");
    });
    assert.deepEqual(rows.rows, [{ singleton: true }]);
  } finally {
    await upgraded.close();
  }

  await writeFile(external, randomBytes(32));
  await assert.rejects(openStore(directory), mismatch);
  await assert.rejects(stat(join(directory, "master.key")), { code: "ENOENT" });
  await writeFile(external, key);
  const reopened = await openStore(directory);
  try {
    const restored = await reopened.execute(token, "studio", "GET");
    assert.equal(restored.contacts[0].name, "Original contact");
    assert.equal(restored.workspaces[0].agencyId, "primary");
  } finally {
    await reopened.close();
  }
});
