import assert from "node:assert/strict";
import fields from "../../db/field-inventory.json";
import inventory from "../../db/policy-inventory.json";
import type { Transaction } from "../../src/server/types";

// Inspect the migrated PostgreSQL 17 database. Include new namespaces, views,
// materialized views, partitions and foreign tables, even outside crm/iam/jobs.
const schemas = "n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'";

async function catalog(db: Transaction) {
  const { rows: relations } = await db.query<{
    name: string;
    kind: string;
    migration_owned: boolean;
    enabled: boolean;
    forced: boolean;
    scoped: boolean;
    options: string[];
    grants: string[];
    references: string[];
    policies: string[];
    triggers: string[];
    view: string | null;
  }>(`
    SELECT format('%I.%I',n.nspname,c.relname) AS name, c.relkind AS kind,
      c.relowner=current_user::regrole AS migration_owned,
      c.relrowsecurity AS enabled, c.relforcerowsecurity AS forced,
      EXISTS (SELECT FROM pg_attribute WHERE attrelid=c.oid AND attname='workspace_id'
        AND attnotnull AND NOT attisdropped) AS scoped,
      coalesce(c.reloptions, '{}') AS options,
      ARRAY(
        SELECT (CASE WHEN g.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(g.grantee) END)
          || ' ' || g.privilege_type || coalesce('(' || a.col || ')','')
          || CASE WHEN g.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END
        FROM (
          SELECT NULL::text AS col, c.relacl AS acl
          UNION ALL
          SELECT attname,attacl FROM pg_attribute
          WHERE attrelid=c.oid AND NOT attisdropped AND attacl IS NOT NULL
        ) a CROSS JOIN LATERAL aclexplode(a.acl) g
        WHERE g.grantee<>c.relowner
      ) AS grants,
      ARRAY(SELECT pg_get_constraintdef(oid) FROM pg_constraint
        WHERE conrelid=c.oid AND contype='f') AS "references",
      ARRAY(SELECT policyname || ' ' || permissive || ' ' || cmd || ' TO '
        || array_to_string(roles, ',') || coalesce(' USING ' || qual,'')
        || coalesce(' CHECK ' || with_check,'')
        FROM pg_policies WHERE schemaname=n.nspname AND tablename=c.relname) AS policies,
      ARRAY(SELECT tgenabled::text || ' ' || pg_get_triggerdef(oid) FROM pg_trigger
        WHERE tgrelid=c.oid AND NOT tgisinternal) AS triggers,
      CASE WHEN c.relkind IN ('v','m') THEN pg_get_viewdef(c.oid) END AS view
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE ${schemas} AND c.relkind IN ('r','p','v','m','f')
    ORDER BY n.nspname COLLATE "C", c.relname COLLATE "C"
  `);
  const { rows: functions } = await db.query<{
    name: string;
    owner: string;
    definer: boolean;
    settings: string[];
    execute: string[];
    digest: string;
  }>(`
    SELECT p.oid::regprocedure::text AS name,
      CASE WHEN p.proowner=current_user::regrole THEN 'migration'
        ELSE pg_get_userbyid(p.proowner) END AS owner,
      p.prosecdef AS definer, coalesce(p.proconfig,'{}') AS settings,
      ARRAY(SELECT (CASE WHEN g.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(g.grantee) END)
          || CASE WHEN g.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END
        FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) g
        WHERE g.grantee<>p.proowner)::text[] AS execute,
      encode(sha256(convert_to(p.prosrc, 'UTF8')),'hex') AS digest
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE ${schemas}
  `);
  return {
    relations: Object.fromEntries(
      relations.map(({ name, ...row }) => [
        name,
        {
          ...row,
          grants: row.grants.sort(),
          triggers: row.triggers.sort(),
          references: row.references.sort(),
          policies: row.policies.sort(),
        },
      ]),
    ),
    functions: Object.fromEntries(
      functions.map(({ name, ...row }) => [
        name,
        {
          ...row,
          execute: row.execute.sort(),
        },
      ]),
    ),
  };
}

// Classifications are decisions in version control. Never infer an exemption
// just because the live relation has row security switched off.
const categories = new Map([
  ["workspace", "crm"],
  ["job", "jobs"],
  ["assignment", "iam"],
  ["support", "iam"],
  ["directory", "iam"],
  ["invoker", "iam"],
]);

export async function verifyInventory(db: Transaction) {
  const { relations, functions } = await catalog(db);
  assert.deepEqual(
    Object.keys(relations).sort(),
    inventory.relations.map((entry) => entry.name).sort(),
    "Every database relation needs exactly one classification",
  );
  const expected = Object.entries(fields).flatMap(([group, tables]) =>
    Object.entries(tables).flatMap(([table, columns]) =>
      columns.split(" ").map((column) => {
        if (group === "workspaceDigestArrays")
          return table + "." + column + " text[]";
        const binary = !["operational", "visibleLabels", "digests"].includes(
          group,
        );
        return table + "." + column + (binary ? " bytea" : "");
      }),
    ),
  );
  const actual = await db.query<{ field: string }>(`
    SELECT n.nspname||'.'||c.relname||'.'||a.attname||
      CASE WHEN a.atttypid='bytea'::regtype THEN ' bytea'
           WHEN a.atttypid='text[]'::regtype THEN ' text[]' ELSE '' END AS field
    FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
      JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE ${schemas} AND c.relkind IN ('r','p','v','m','f') AND a.attnum>0 AND NOT a.attisdropped
  `);
  assert.deepEqual(
    actual.rows.map((r) => r.field).sort(),
    expected.sort(),
    "Every field needs exactly one classification and the reviewed storage type",
  );
  for (const entry of inventory.relations) {
    const { name, scope } = entry;
    const row = relations[name];
    const view = scope === "invoker";
    const protectedTable = !view && scope !== "directory";
    assert.equal(categories.get(scope), name.split(".")[0], name + " scope");
    assert.ok(row.migration_owned, name + " owner");
    assert.equal(row.kind, view ? "v" : "r", name + " relation kind");
    assert.equal(row.enabled, protectedTable, name + " RLS enabled");
    assert.equal(row.forced, protectedTable, name + " FORCE RLS");
    if (protectedTable) {
      assert.ok(row.scoped, name + " requires non-null workspace_id");
      assert.ok(row.policies.length, name + " requires explicit policies");
    } else {
      assert.ok(
        view || entry.reason?.trim(),
        name + " requires a directory rationale",
      );
      assert.deepEqual(row.policies, [], name + " unexpected policy");
    }
    assert.deepEqual(
      row.options,
      view ? ["security_invoker=true"] : [],
      name + " options",
    );
    assert.equal(row.view, entry.view ?? null, name + " view definition");
    assert.deepEqual(row.grants, entry.grants, name + " grants");
    assert.deepEqual(row.triggers, entry.triggers ?? [], name + " triggers");
    assert.deepEqual(
      row.references,
      entry.references ?? [],
      name + " foreign keys",
    );
    assert.deepEqual(row.policies, entry.policies ?? [], name + " policies");
  }
  assert.deepEqual(
    Object.keys(functions).sort(),
    Object.keys(inventory.functions).sort(),
    "Database functions",
  );
  for (const [name, expected] of Object.entries(inventory.functions)) {
    const fn = functions[name];
    if (fn.definer) {
      assert.notEqual(fn.owner, "migration", name + " definer owner");
      assert.deepEqual(
        fn.settings,
        ["search_path=pg_catalog"],
        name + " search path",
      );
      assert.ok(!fn.execute.includes("PUBLIC"), name + " public execute");
    }
    assert.deepEqual(fn, expected, name + " function");
  }
}

// Run once after bootstrap, before the fixture enables the three logins.
export async function verifyRoles(db: Transaction) {
  const { rows } = await db.query<{
    name: string;
    safe: boolean;
    memberships: string[];
  }>(`
    SELECT r.rolname AS name,
      NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR
        r.rolinherit OR r.rolcanlogin OR r.rolreplication) AS safe,
      ARRAY(SELECT pg_get_userbyid(m.roleid)::text ||
        CASE WHEN m.admin_option OR m.inherit_option OR NOT m.set_option
          THEN ' (unexpected membership options)' ELSE '' END
        FROM pg_auth_members m WHERE m.member=r.oid) AS memberships
    FROM pg_roles r WHERE r.rolname !~ '^pg_' AND r.rolname<>current_user
  `);
  const memberships: Record<string, string[]> = {};
  for (const role of rows) {
    assert.ok(role.safe, role.name + " must start unprivileged and NOLOGIN");
    memberships[role.name] = role.memberships.sort();
  }
  assert.deepEqual(memberships, inventory.roles, "Role membership");
}
