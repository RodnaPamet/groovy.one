import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { crmRepository } from "../../src/server/crm";
import { recordCrypto, workspaceCrypto } from "../../src/server/protection";
import { bootstrap } from "../../src/server/store";
import { loadWorkspaceKey } from "../../src/server/workspace-keys";

test("v2 envelopes and exact matches are purpose, generation and workspace specific", () => {
  const dek = randomBytes(32);
  for (const bad of [0, -1, 1.5, 2 ** 31, NaN]) {
    assert.throws(
      () => recordCrypto(dek, "alpha", "records", bad),
      /generation/,
    );
  }
  assert.throws(
    () => recordCrypto(dek, "alpha", "unknown" as never, 1),
    /purpose/,
  );
  const a = recordCrypto(dek, "alpha", "records", 1);
  const integration = recordCrypto(dek, "alpha", "integration", 1);
  assert.throws(
    () => integration.emailIndex("example@example.test"),
    /lookup purpose/,
  );
  assert.throws(
    () => integration.seal("id", "contact.name", "value"),
    /key purpose/,
  );
  assert.throws(
    () => a.seal("id", "integration.scenario.config", "value"),
    /key purpose/,
  );
  const email = "example@example.test";
  const encrypted = a.seal("id", "contact.email", email);
  assert.deepEqual([...encrypted.subarray(0, 5)], [2, 0, 0, 0, 1]);
  assert.equal(a.open("id", "contact.email", encrypted), email);
  assert.notDeepEqual(a.seal("id", "contact.email", email), encrypted);
  assert.deepEqual(a.emailIndex(" EXAMPLE@EXAMPLE.TEST "), a.emailIndex(email));
  assert.equal(a.emailIndex(" "), null);
  for (const other of [
    recordCrypto(dek, "alpha", "records", 2),
    recordCrypto(dek, "beta", "records", 1),
    workspaceCrypto(dek, "alpha"),
  ]) {
    assert.throws(() => other.open("id", "contact.email", encrypted));
    assert.notDeepEqual(other.emailIndex(email), a.emailIndex(email));
  }
  assert.throws(
    () => integration.open("id", "contact.email", encrypted),
    /key purpose/,
  );
  for (const pos of [0, 4, 5, 17, 33]) {
    const altered = Buffer.from(encrypted);
    altered[pos] ^= 1;
    assert.throws(() => a.open("id", "contact.email", altered));
  }
  assert.throws(() => a.open("id", "contact.name", encrypted));
  assert.throws(() => a.open("different", "contact.email", encrypted));
});

test("008 upgrade rolls back on corrupt credentials and retries all field classes without a plaintext copy", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const root = randomBytes(32);
  const workspace = "alpha";
  const owner = randomUUID(),
    operator = randomUUID(),
    grant = randomUUID(),
    binding = randomUUID();
  const identity = workspaceCrypto(root, "groovy.identity.v1");
  const old = workspaceCrypto(root, workspace);
  const contact = {
    name: "v2:literal-name-canary",
    email: "unique-canary@example.test",
    phone: "+12025550129",
    source: "source-canary",
    owner: "owner-canary",
    company: "company-canary",
    notes: "notes-canary",
    title: "opportunity-canary",
  };
  const secret = "credentials-canary",
    config = "config-canary",
    reason = "reason-canary";
  const files = (await readdir("db"))
    .filter((f) => /^00[1-8]-.*\.sql$/.test(f))
    .sort();
  for (const file of files) {
    await db.exec(await readFile("db/" + file, "utf8"));
    if (file === "001-crm.sql") {
      await db.exec(
        "INSERT INTO crm.workspace VALUES ('alpha','A'),('beta','B'); INSERT INTO crm.stage VALUES ('alpha','new','New lead',0)",
      );
      await db.transaction(async (tx) => {
        const crm = crmRepository(tx, workspace, old);
        await crm.save(contact);
        for (let i = 0; i < 100; i++) await crm.save({ name: "Batch " + i });
      });
    }
  }
  for (const actor of [owner, operator]) {
    const email = actor + "@example.test";
    await db.query(
      "INSERT INTO iam.account(id,email_enc,email_index,pass_hash) VALUES ($1,$2,$3,'unused')",
      [
        actor,
        identity.seal(actor, "account.email", email),
        identity.emailIndex(email),
      ],
    );
  }
  await db.query(
    `INSERT INTO iam.support_grant(id,workspace_id,approved_by,operator_id,reason_enc,expires_at)
    VALUES ($1,'alpha',$2,$3,$4,now()+interval '30 minutes')`,
    [
      grant,
      owner,
      operator,
      workspaceCrypto(root, "groovy.support.v1/alpha").seal(
        grant,
        "support.reason",
        reason,
      ),
    ],
  );
  const legacy = workspaceCrypto(root, "groovy.integration.v1/alpha");
  await db.query(
    `INSERT INTO crm.integration(workspace_id,provider,revision,state,owner_id,binding_id,
    target_hint,config_enc,credentials_enc,credential_revision)
    VALUES ('alpha','scenario',4,'paused',$1,$2,'test',$3,$4,2)`,
    [
      owner,
      binding,
      legacy.seal(binding, "integration.scenario.config", config),
      randomBytes(10),
    ],
  );
  await db.exec(
    "INSERT INTO crm.integration(workspace_id,provider) VALUES ('alpha','higgsfield')",
  );
  const read = async () =>
    (
      await db.query<Record<string, Uint8Array>>(`
    SELECT c.name_enc,c.email_enc,c.phone_enc,c.company_enc,c.owner_enc,c.source_enc,c.notes_enc,c.email_index,
      o.title_enc,i.credentials_enc,i.config_enc,s.reason_enc
    FROM crm.contact c JOIN crm.opportunity o ON o.contact_id=c.id AND o.workspace_id=c.workspace_id
    JOIN crm.integration i ON i.workspace_id=c.workspace_id JOIN iam.support_grant s ON s.workspace_id=c.workspace_id
    WHERE c.email_index IS NOT NULL AND i.provider='scenario'`)
    ).rows[0];
  const before = await read();
  await db.query(
    "UPDATE crm.contact SET email_index=$1 WHERE email_index IS NOT NULL",
    [randomBytes(32)],
  );
  await assert.rejects(bootstrap(db, root), /Invalid contact index/);
  await db.query(
    "UPDATE crm.contact SET email_index=$1 WHERE email_index IS NOT NULL",
    [before.email_index],
  );
  await assert.rejects(bootstrap(db, root), /Invalid encrypted field/);
  assert.deepEqual(await read(), before);
  assert.deepEqual(
    (await db.query("SELECT to_regclass('crm.workspace_key') AS keys")).rows,
    [{ keys: null }],
  );
  await db.query(
    "UPDATE crm.integration SET credentials_enc=$1 WHERE provider='scenario'",
    [legacy.seal(binding, "integration.scenario.credentials.2", secret)],
  );
  await bootstrap(db, root);
  await db.exec("RESET ROLE");
  const after = await read();
  for (const [field, bytes] of Object.entries(after)) {
    assert.deepEqual([...bytes.slice(0, 5)], [2, 0, 0, 0, 1], field);
    assert.notDeepEqual(bytes, before[field]);
    for (const marker of [...Object.values(contact), secret, config, reason])
      assert.equal(Buffer.from(bytes).includes(marker), false);
  }
  assert.equal(
    (await db.query("SELECT DISTINCT wrapped FROM crm.workspace_key")).rows
      .length,
    6,
  );
  assert.deepEqual(
    (
      await db.query(
        "SELECT count(*)::int AS n FROM crm.contact WHERE version=1 AND get_byte(name_enc,0)=2",
      )
    ).rows,
    [{ n: 101 }],
  );
  const records = await loadWorkspaceKey(db, root, workspace, "records");
  const repo = crmRepository(db, workspace, records);
  const found = await repo.findByEmail("  UNIQUE-CANARY@EXAMPLE.TEST ");
  assert.ok(found);
  const { title, ...values } = contact;
  for (const [key, value] of Object.entries(values))
    assert.equal(found[key as keyof typeof values], value);
  assert.equal(found.opportunity.title, title);
  assert.equal(await repo.findByEmail("absent@example.test"), null);
  assert.equal(await repo.findByEmail(" "), null);
  const connector = await loadWorkspaceKey(db, root, workspace, "integration");
  assert.equal(
    connector.open(
      binding,
      "integration.scenario.credentials.2",
      after.credentials_enc,
    ),
    secret,
  );
  assert.equal(
    connector.open(binding, "integration.scenario.config", after.config_enc),
    config,
  );
  assert.equal(
    (await loadWorkspaceKey(db, root, workspace, "support")).open(
      grant,
      "support.reason",
      after.reason_enc,
    ),
    reason,
  );
  await assert.rejects(
    db.query("UPDATE crm.contact SET name_enc=$1 WHERE id=$2", [
      before.name_enc,
      found.id,
    ]),
    { code: "23514" },
  );
  await assert.rejects(
    loadWorkspaceKey(db, randomBytes(31), workspace, "records"),
    /Invalid wrapping key/,
  );
  await assert.rejects(
    loadWorkspaceKey(db, randomBytes(32), workspace, "records"),
  );
  for (const change of [
    "SET wrapped=(SELECT wrapped FROM crm.workspace_key WHERE workspace_id='beta' AND purpose='records')",
    "SET wrapped=(SELECT wrapped FROM crm.workspace_key WHERE workspace_id='alpha' AND purpose='integration')",
    "SET generation=2",
    "SET status='retired'",
  ]) {
    await assert.rejects(
      db.transaction(async (tx) => {
        await tx.exec(
          "UPDATE crm.workspace_key " +
            change +
            " WHERE workspace_id='alpha' AND purpose='records'",
        );
        await loadWorkspaceKey(tx, root, workspace, "records");
      }),
      /authenticate|unavailable/,
    );
  }
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.query("UPDATE crm.contact SET email_index=$1 WHERE id=$2", [
        records.emailIndex("swap@example.test"),
        found.id,
      ]);
      await crmRepository(tx, workspace, records).findByEmail(
        "swap@example.test",
      );
    }),
    /Invalid contact index/,
  );
  await bootstrap(db, root);
  await db.exec("RESET ROLE");
  assert.deepEqual(await read(), after);
  await db.exec("DELETE FROM iam.key_binding");
  await assert.rejects(bootstrap(db, root), /Master key verification failed/);
});
