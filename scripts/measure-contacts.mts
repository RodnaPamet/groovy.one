// Run only against an empty, disposable local PostgreSQL 17 cluster.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { postgres } from "../src/server/postgres";
import { bootstrap, openStore, inWorkspace } from "../src/server/store";
import { loadWorkspaceKey } from "../src/server/workspace-keys";
import { phoneIndex } from "../src/server/record-values";
import { registerOwner } from "../tests/data/owner";
import type { Transaction } from "../src/server/types";
import { recordRequest } from "../src/server/records";

const url = new URL(process.env.GROOVY_TEST_POSTGRES!);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
const db = postgres(url.href, 1);
const key = randomBytes(32);
const dir = await mkdtemp(join(tmpdir(), "measure-contacts-"));
delete process.env.GROOVY_MASTER_KEY_FILE;
const email = (i: number) => "p" + i + "@example.test";
const phone = (i: number) => "+1202" + String(i).padStart(7, "0");
async function login(role: "app" | "identity") {
  const u = new URL(url);
  u.username = "groovy_" + role;
  u.password = randomBytes(32).toString("hex");
  await db.exec(
    "ALTER ROLE " + u.username + " LOGIN PASSWORD '" + u.password + "'",
  );
  return u.href;
}
async function seed(tx: Transaction, w: string) {
  const k = await loadWorkspaceKey(tx, key, w, "records");
  const {
    rows: [{ n }],
  } = await tx.query<{ n: number }>(
    "SELECT count(*)::int n FROM crm.contact WHERE workspace_id=$1",
    [w],
  );
  const fields = [
    "name",
    "email",
    "phone",
    "company",
    "owner",
    "source",
    "notes",
  ];
  for (let start = n; start < 50000; start += 500) {
    const params: unknown[] = [w];
    const tuples = [];
    for (let i = start; i < Math.min(50000, start + 500); i++) {
      const id = randomUUID(),
        deal = randomUUID();
      const v = [
        "Person " + i,
        email(i),
        phone(i),
        "Company " + i,
        "Agent",
        "Fixture",
        "",
      ];
      tuples.push(
        "(" +
          [
            id,
            deal,
            ...fields.map((f, j) => k.seal(id, "contact." + f, v[j])),
            k.emailIndex(email(i)),
            phoneIndex(k, phone(i)),
            k.seal(deal, "opportunity.title", "Deal " + i),
          ]
            .map(
              (x, j) => "$" + params.push(x) + (j < 2 ? "::uuid" : "::bytea"),
            )
            .join(",") +
          "," +
          i +
          ")",
      );
    }
    await tx.query(
      `WITH data(id,deal,n,e,p,c,o,s,m,ei,pi,t,i) AS (VALUES ${tuples.join(",")}),
 people AS (INSERT INTO crm.contact(workspace_id,id,name_enc,email_enc,phone_enc,company_enc,owner_enc,source_enc,notes_enc,email_index,phone_index,created_at)
 SELECT $1,id,n,e,p,c,o,s,m,ei,pi,timestamptz '2024-01-01'+i*interval '1 second' FROM data RETURNING id)
 INSERT INTO crm.opportunity(workspace_id,id,contact_id,stage_id,title_enc,value_cents)
 SELECT $1,d.deal,d.id,'new',d.t,100 FROM data d JOIN people p USING(id)`,
      params,
    );
  }
  assert.equal(
    (await tx.query("SELECT FROM crm.contact WHERE workspace_id=$1", [w])).rows
      .length,
    50000,
  );
}
type Plan = {
  "Node Type": string;
  "Index Name"?: string;
  "Relation Name"?: string;
  Plans?: Plan[];
};
function describe(p: Plan): string {
  return (
    [p["Node Type"], p["Index Name"] ?? p["Relation Name"]]
      .filter(Boolean)
      .join(" ") +
    (p.Plans ? " (" + p.Plans.map(describe).join(", ") + ")" : "")
  );
}
try {
  assert.equal(
    (
      await db.query(
        "SELECT FROM pg_namespace WHERE nspname IN ('crm','iam','jobs')",
      )
    ).rows.length,
    0,
  );
  await writeFile(join(dir, "master.key"), key, { mode: 0o600 });
  await bootstrap(db, key);
  await db.exec("RESET ROLE");
  const store = await openStore(
    dir,
    await login("app"),
    await login("identity"),
  );
  try {
    const token = await registerOwner(store, dir);
    const clients = ["studio", "harbor"];
    for (const w of clients) {
      await db.transaction((tx) => seed(tx, w));
      await inWorkspace(
        db,
        token,
        w,
        async (tx, scope) => {
          const k = await loadWorkspaceKey(tx, key, w, "records");
          const { rows } = await tx.query<{ id: string }>(
            "SELECT id FROM crm.contact WHERE workspace_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1000",
            [w],
          );
          for (const [i, row] of rows.entries()) {
            await recordRequest(tx, w, scope.actor, "admin", k, {
              action: "add",
              contactId: row.id,
              item:
                i % 2
                  ? { kind: "email", value: email(51000 + i) }
                  : { kind: "phone", value: phone(51000 + i) },
            });
          }
        },
        "admin",
      );
      console.log(w, 50000, "+ 1000 alternate points");
    }
    await db.exec(
      "ANALYZE crm.contact; ANALYZE crm.opportunity; ANALYZE crm.record_item",
    );
    for (const w of clients) {
      for (const filter of [
        { kind: "all" },
        { kind: "email", value: email(45) },
        { kind: "phone", value: phone(45) },
      ]) {
        const result = await inWorkspace(db, token, w, async (tx, scope) => {
          const k = await loadWorkspaceKey(tx, key, w, "records");
          const plans: string[] = [];
          const probe: Transaction = {
            ...tx,
            async query<T>(sql: string, args?: unknown[]) {
              if (sql.includes("SELECT c.id,c.name_enc")) {
                const { rows } = await tx.query<{
                  "QUERY PLAN": { Plan: Plan }[];
                }>("EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) " + sql, args);
                plans.push(describe(rows[0]["QUERY PLAN"][0].Plan));
              }
              return tx.query<T>(sql, args);
            },
          };
          await recordRequest(probe, w, scope.actor, "admin", k, {
            action: "search",
            filter,
          });
          return plans;
        });
        const times = [];
        for (let i = 0; i < 35; i++) {
          const lookup =
            i % 2 === 0 && filter.kind !== "all"
              ? {
                  kind: filter.kind,
                  value: filter.kind === "email" ? email(51001) : phone(51002),
                }
              : filter;
          const before = performance.now();
          const data = (await store.manage(token, w, "records", {
            action: "search",
            filter: lookup,
          })) as { contacts: { email: string }[] };
          const elapsed = performance.now() - before;
          assert.equal(data.contacts.length, filter.kind === "all" ? 10 : 1);
          if (filter.kind !== "all" && lookup === filter)
            assert.equal(data.contacts[0].email, email(45));
          if (i >= 5) times.push(elapsed);
        }
        console.log(
          w,
          filter.kind,
          "p95 ms",
          times.sort((a, b) => a - b)[28].toFixed(2),
          ...result,
        );
      }
    }
  } finally {
    await store.close();
  }
} finally {
  await db.close();
  await rm(dir, { recursive: true, force: true });
}
