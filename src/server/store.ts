import { randomBytes } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { crmRepository } from "./crm";
import { examples, stages, workspaces } from "./fixtures";
import { workspaceCrypto } from "./protection";
import { CrmError, requireWorkspace, validateContact } from "./validation";

async function loadKey(directory: string) {
  const file = path.join(directory, "master.key");
  try {
    return await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  // An existing cluster and missing key means the data needs recovery.
  // Never silently provision a substitute key for that cluster.
  const cluster = await stat(path.join(directory, "pgdata", "PG_VERSION")).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (cluster) throw new Error("Restore the demo master.key before opening this database.");
  const key = randomBytes(32);
  await writeFile(file, key, { flag: "wx", mode: 0o600 });
  return key;
}

async function bootstrap(db: PGlite, key: Buffer) {
  const installed = await db.query<{ ready: boolean }>(
    "SELECT to_regclass('crm.workspace') IS NOT NULL AS ready",
  );
  if (!installed.rows[0].ready) {
    const sql = await readFile(path.join(process.cwd(), "db", "001-crm.sql"), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      for (const workspace of workspaces) {
        await tx.query("INSERT INTO crm.workspace VALUES ($1,$2)", [workspace.id, workspace.name]);
        for (const [position, stage] of stages.entries()) {
          await tx.query("INSERT INTO crm.stage VALUES ($1,$2,$3,$4)",
            [workspace.id, stage.id, stage.name, position]);
        }
        const repository = crmRepository(tx, workspace.id, workspaceCrypto(key, workspace.id));
        const now = Date.now();
        for (const [i, contact] of examples(workspace.id).entries()) {
          await repository.save(contact, new Date(now - (i * 34 + 1) * 3600000));
        }
      }
    });
  }
  // Never leave bootstrap privileges active for an accidental unscoped query.
  await db.exec("SET ROLE app_user");
}

export async function inWorkspace<T>(db: PGlite, id: string, use: (tx: Transaction) => Promise<T>) {
  requireWorkspace(id);
  return db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE app_user");
    await tx.query("SELECT set_config('app.tenant_id', $1, true)", [id]);
    return use(tx);
  });
}

export async function openStore(directory: string) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const key = await loadKey(directory);
  if (key.length !== 32) throw new Error("Invalid demo master.key");
  const db = new PGlite(path.join(directory, "pgdata"));
  try {
    await bootstrap(db, key);
  } catch (error) {
    await db.close();
    throw error;
  }

  async function execute(id: string, method: "GET" | "POST" | "PATCH", body?: unknown) {
    const input = method === "GET" ? null :
      method === "POST" ? validateContact(body, false) : validateContact(body, true);
    try {
      return await inWorkspace(db, id, async (tx) => {
        const repository = crmRepository(tx, id, workspaceCrypto(key, id));
        if (input) await repository.save(input);
        return repository.snapshot();
      });
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        throw new CrmError(409, "DUPLICATE_EMAIL", "A contact with this email already exists in this workspace.");
      }
      throw error;
    }
  }

  return { db, execute, close: () => db.close() };
}

export type CrmStore = Awaited<ReturnType<typeof openStore>>;
const runtime = globalThis as typeof globalThis & { groovyStore?: Promise<CrmStore> };

// The embedded database has a single owner, including through Next hot reloads.
export function demoStore() {
  runtime.groovyStore ??= openStore(path.resolve(process.env.GROOVY_DATA_DIR || ".data"));
  return runtime.groovyStore;
}
