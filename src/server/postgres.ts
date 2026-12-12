import { Pool, type PoolClient } from "pg";
import type { Database, Transaction } from "./types";

function commands(client: Pool | PoolClient): Transaction {
  return {
    async query<T>(sql: string, values?: unknown[]) {
      const result = await client.query(sql, values);
      return { rows: result.rows as T[], affectedRows: result.rowCount ?? 0 };
    },
    exec: (sql) => client.query(sql),
  };
}

export function postgres(url: string, max = 6): Database {
  const pool = new Pool({
    connectionString: url,
    max,
    connectionTimeoutMillis: 5000,
  });
  return {
    ...commands(pool),
    get closed() {
      return pool.ended;
    },
    close: () => pool.end(),
    async transaction<T>(use: (tx: Transaction) => Promise<T>) {
      const client = await pool.connect();
      let release = false;
      try {
        await client.query("BEGIN");
        const result = await use(commands(client));
        await client.query("COMMIT");
        release = true;
        return result;
      } finally {
        try {
          if (!release) {
            await client.query("ROLLBACK");
            release = true;
          }
        } finally {
          client.release(!release);
        }
      }
    },
  };
}

export async function checkLogin(db: Database, name: string) {
  const { rows } = await db.query(
    `SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolname=$1
    AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolinherit)
    AND NOT EXISTS (SELECT FROM pg_roles r WHERE pg_has_role(r.oid,'MEMBER')
      AND (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb
        OR r.rolname <> ALL($2::text[])))
    AND NOT EXISTS (SELECT FROM pg_class WHERE relnamespace IN
      (SELECT oid FROM pg_namespace WHERE nspname IN ('iam','crm','jobs')) AND pg_has_role(relowner,'MEMBER'))`,
    [
      name,
      [
        name,
        ...(name === "groovy_identity"
          ? ["access_user", "provision_user", "app_user", "support_viewer"]
          : name === "groovy_app"
            ? ["app_user"]
            : ["job_user"]),
      ],
    ],
  );
  if (!rows.length) throw Error("Unsafe database login for " + name);
}
