import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { audit, principal, sessionRequest } from "./identity";
import { team } from "./team";
import { integrations } from "./integrations";
import type { Workspace } from "./types";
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
  const cluster = await stat(
    path.join(directory, "pgdata", "PG_VERSION"),
  ).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (cluster)
    throw new Error(
      "Restore the demo master.key before opening this database.",
    );
  const key = randomBytes(32);
  await writeFile(file, key, { flag: "wx", mode: 0o600 });
  return key;
}

async function bootstrap(db: PGlite, key: Buffer) {
  const installed = await db.query<{ ready: boolean }>(
    "SELECT to_regclass('crm.workspace') IS NOT NULL AS ready",
  );
  if (!installed.rows[0].ready) {
    const sql = await readFile(
      path.join(process.cwd(), "db", "001-crm.sql"),
      "utf8",
    );
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      for (const workspace of workspaces) {
        await tx.query("INSERT INTO crm.workspace VALUES ($1,$2)", [
          workspace.id,
          workspace.name,
        ]);
        for (const [position, stage] of stages.entries()) {
          await tx.query("INSERT INTO crm.stage VALUES ($1,$2,$3,$4)", [
            workspace.id,
            stage.id,
            stage.name,
            position,
          ]);
        }
        const repository = crmRepository(
          tx,
          workspace.id,
          workspaceCrypto(key, workspace.id),
        );
        const now = Date.now();
        for (const [i, contact] of examples(workspace.id).entries()) {
          await repository.save(
            contact,
            new Date(now - (i * 34 + 1) * 3600000),
          );
        }
      }
    });
  }
  // Apply upgrades separately from seeding so pre-auth installations retain
  // their original key and CRM data. A failed migration leaves no partial DDL.
  for (const [table, file] of [
    ["iam.account", "002-access.sql"],
    ["crm.integration", "003-integrations.sql"],
  ]) {
    const check = await db.query<{ pending: boolean }>(
      "SELECT to_regclass($1) IS NULL AS pending",
      [table],
    );
    if (check.rows[0].pending) {
      const sql = await readFile(path.join(process.cwd(), "db", file), "utf8");
      await db.transaction((tx) => tx.exec(sql));
    }
  }
  // Never leave bootstrap privileges active for an accidental unscoped query.
  await db.exec("SET ROLE app_user");
}

type Scope = { id: string; actor: string; workspaces: Workspace[] };
type Access = Workspace["role"];

export async function inWorkspace<T>(
  db: PGlite,
  token: string,
  requested: string,
  use: (tx: Transaction, scope: Scope) => Promise<T>,
  required: Access = "viewer",
  action = "crm.read",
) {
  const requestId = randomUUID();
  let actor: string | undefined;
  try {
    return await db.transaction(async (tx) => {
      const user = await principal(tx, token);
      actor = user.id;
      const id = requested || user.workspaces[0]?.id;
      const workspace = user.workspaces.find((w) => w.id === id);
      if (
        !workspace ||
        (required === "admin" && workspace.role !== "admin") ||
        (required === "editor" && workspace.role === "viewer")
      ) {
        throw new CrmError(
          403,
          "ACCESS_DENIED",
          "You do not have permission for this workspace.",
        );
      }
      await tx.query(
        "SELECT set_config('app.tenant_id',$1,true),set_config('app.request_id',$2,true)",
        [id, requestId],
      );
      await tx.exec("SET LOCAL ROLE app_user");
      const result = await use(tx, {
        id,
        actor: user.id,
        workspaces: user.workspaces,
      });
      if (action !== "crm.read")
        await audit(tx, requestId, action, "ok", user.id, id);
      return result;
    });
  } catch (error) {
    if (error instanceof CrmError && error.status === 403) {
      // Only identifiers from the directory belong in a denial log.
      await db.transaction((tx) =>
        audit(tx, requestId, action, error.code, actor),
      );
    }
    throw error;
  }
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

  const identity = workspaceCrypto(key, "groovy.identity.v1");
  const session = (token: string, body?: unknown) =>
    sessionRequest(db, identity, directory, token, body);

  async function manage(
    token: string,
    id: string,
    area: "team" | "integrations",
    body?: unknown,
  ) {
    return inWorkspace(
      db,
      token,
      id,
      async (tx, scope) => {
        if (area === "team") {
          await tx.exec("SET LOCAL ROLE access_user");
          return team(tx, identity, id, scope.actor, body);
        }
        return integrations(
          tx,
          workspaceCrypto(key, "groovy.integration.v1/" + id),
          id,
          scope.actor,
          body,
        );
      },
      "admin",
      area + (body === undefined ? ".read" : ".change"),
    );
  }

  async function execute(
    token: string,
    id: string,
    method: "GET" | "POST" | "PATCH",
    body?: unknown,
  ) {
    if (id) requireWorkspace(id);
    try {
      return await inWorkspace(
        db,
        token,
        id,
        async (tx, scope) => {
          const repository = crmRepository(
            tx,
            scope.id,
            workspaceCrypto(key, scope.id),
          );
          if (method !== "GET")
            await repository.save(
              method === "POST"
                ? validateContact(body, false)
                : validateContact(body, true),
            );
          return repository.snapshot(scope.workspaces);
        },
        method === "GET" ? "viewer" : "editor",
        method === "GET"
          ? "crm.read"
          : method === "POST"
            ? "crm.create"
            : "crm.edit",
      );
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        throw new CrmError(
          409,
          "DUPLICATE_EMAIL",
          "A contact with this email already exists in this workspace.",
        );
      }
      throw error;
    }
  }

  return { db, session, manage, execute, close: () => db.close() };
}

export type CrmStore = Awaited<ReturnType<typeof openStore>>;
const runtime = globalThis as typeof globalThis & {
  groovyStore?: Promise<CrmStore>;
};

// The embedded database has a single owner, including through Next hot reloads.
export function demoStore() {
  runtime.groovyStore ??= openStore(
    path.resolve(process.env.GROOVY_DATA_DIR || ".data"),
  );
  return runtime.groovyStore;
}
