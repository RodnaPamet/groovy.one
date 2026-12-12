import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PGlite } from "@electric-sql/pglite";
import { crmRepository } from "../../src/server/crm";
import { workspaceCrypto } from "../../src/server/protection";
import { openStore } from "../../src/server/store";
import { registerOwner } from "./owner";

test("upgrade adds access controls to an existing encrypted database without overwriting customer edits", async (t) => {
  const external = process.env.GROOVY_MASTER_KEY_FILE;
  delete process.env.GROOVY_MASTER_KEY_FILE;
  t.after(() => {
    if (external !== undefined) process.env.GROOVY_MASTER_KEY_FILE = external;
  });
  const directory = await mkdtemp(join(tmpdir(), "groovy-upgrade-"));
  let close: (() => Promise<void>) | undefined;
  t.after(async () => {
    await close?.();
    await rm(directory, { recursive: true, force: true });
  });
  const key = randomBytes(32);
  await writeFile(join(directory, "master.key"), key, { mode: 0o600 });
  const previous = new PGlite(join(directory, "pgdata"));
  try {
    await previous.exec(await readFile("db/001-crm.sql", "utf8"));
    await previous.exec(
      "INSERT INTO crm.workspace VALUES ('studio','Existing client'); INSERT INTO crm.stage VALUES ('studio','new','New lead',0)",
    );
    await previous.transaction(async (tx) => {
      const crm = crmRepository(tx, "studio", workspaceCrypto(key, "studio"));
      await crm.save({
        name: "Migration sample",
        value: 17.95,
        notes: "Retain this note",
      });
    });
    // A migration conflict must fail closed. Fixing the fixture should
    // permit a retry, including the preceding CREATE ROLE in the same script.
    await previous.exec("CREATE SCHEMA iam");
  } finally {
    await previous.close();
  }
  await assert.rejects(openStore(directory), { code: "42P06" });
  const repair = new PGlite(join(directory, "pgdata"));
  try {
    await repair.exec("ALTER SCHEMA iam RENAME TO prior_empty_namespace");
  } finally {
    await repair.close();
  }
  const current = await openStore(directory);
  close = current.close;
  await assert.rejects(current.execute("", "studio", "GET"), { status: 401 });
  const token = await registerOwner(current, directory);
  const result = await current.execute(token, "", "GET");
  assert.equal(result.workspaces.length, 1);
  assert.equal(result.workspaces[0].name, "Existing client");
  assert.equal(result.contacts.length, 1);
  assert.equal(result.contacts[0].notes, "Retain this note");
  assert.equal(result.contacts[0].opportunity.value, 17.95);
  assert.deepEqual(await readFile(join(directory, "master.key")), key);
});
