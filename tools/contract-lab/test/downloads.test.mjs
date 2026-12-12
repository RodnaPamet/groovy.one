import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { inWorkspace, seal } from "../src/boundary.mjs";
import { privateDownloads, sealObject } from "../src/downloads.mjs";

test("private download links bind the actor, workspace, approval, digest and lifetime", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readFile("schema.sql", "utf8"));
  const key = randomBytes(32);
  const mediaKey = randomBytes(32);
  const bytes = Buffer.concat([
    Buffer.from([0, 255, 128]),
    Buffer.from("fictional approved local asset"),
  ]);
  const checksum = createHash("sha256").update(bytes).digest();
  const id = randomUUID();
  const render = randomUUID();
  const connection = randomUUID();
  const locator = "private-fixture";
  const stored = sealObject(mediaKey, "alpha", id, bytes);
  assert.equal(stored.includes(bytes), false);
  const mediaKeys = new Map([["alpha", mediaKey]]);
  const objects = new Map([["alpha", new Map([[locator, stored]])]]);
  let allowed = true,
    time = 0;
  const { issue, redeem } = privateDownloads({
    db,
    key,
    objects,
    mediaKeyFor: (tenant) => mediaKeys.get(tenant),
    now: () => time,
    authorized: async () => allowed,
  });
  const sql = (query, params) =>
    inWorkspace(db, "alpha", (tx) => tx.query(query, params));
  const sealField = (table, row, field, value) =>
    seal(key, { tenant: "alpha", table, row, field, version: "v1" }, value);
  await sql(
    "INSERT INTO crm.connection VALUES ('alpha',$1,'scenario',$2,true)",
    [connection, sealField("connection", connection, "secret", "demo")],
  );
  await sql(
    "INSERT INTO crm.render (tenant_id,id,connection_id,intent_key,brief_encrypted) VALUES ('alpha',$1,$2,$3,$4)",
    [
      render,
      connection,
      randomUUID(),
      sealField("render", render, "brief", "mock"),
    ],
  );
  await sql("INSERT INTO crm.asset VALUES ('alpha',$1,$2,$3,$4)", [
    id,
    render,
    checksum,
    sealField("asset", id, "locator", locator),
  ]);
  const link = () => issue("person", "alpha", id);
  const read = (url) => redeem("person", "alpha", url);
  assert.equal(await link(), null);
  await sql("UPDATE crm.render SET status='approved'");
  assert.equal(await issue("person", "beta", id), null);
  const url = await link();
  assert.match(url, /^https:\/\/download\.invalid\/[a-zA-Z0-9_-]{43}$/);
  assert.equal(await redeem("person", "beta", url), null);
  assert.equal(await redeem("other", "alpha", url), null);
  assert.equal(await read(url + "x"), null);
  assert.deepEqual(await Promise.all([read(url), read(url)]), [bytes, null]);
  const stale = await link();
  allowed = false;
  assert.equal(await read(stale), null);
  assert.equal(await link(), null);
  allowed = true;
  const expired = await link();
  time += 60_000;
  assert.equal(await read(expired), null);
  const blocked = await link();
  await sql("UPDATE crm.render SET status='blocked'");
  assert.equal(await read(blocked), null);
  await sql("UPDATE crm.render SET status='approved'");
  mediaKeys.clear();
  assert.equal(await read(await link()), null);
  mediaKeys.set("alpha", mediaKey);
  for (const invalid of [
    bytes,
    sealObject(key, "alpha", id, bytes),
    sealObject(mediaKey, "beta", id, bytes),
    sealObject(mediaKey, "alpha", randomUUID(), bytes),
  ]) {
    objects.get("alpha").set(locator, invalid);
    assert.equal(await read(await link()), null);
  }
  const replaced = await link();
  const changed = Buffer.from("changed");
  objects.get("alpha").set(locator, sealObject(mediaKey, "alpha", id, changed));
  await sql("UPDATE crm.asset SET sha256=$1", [
    createHash("sha256").update(changed).digest(),
  ]);
  assert.equal(await read(replaced), null);
  await sql("UPDATE crm.asset SET sha256=$1", [checksum]);
  assert.equal(await read(await link()), null);
  objects.clear();
  assert.equal(await read(await link()), null);
});
