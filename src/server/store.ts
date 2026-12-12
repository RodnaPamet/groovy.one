import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { audit, principal, profile, sessionRequest } from "./identity";
import { staffRequest } from "./staff";
import { team } from "./team";
import { integrations } from "./integrations";
import type { Workspace } from "./types";
import { crmRepository } from "./crm";
import { provision } from "./portfolio";
import { loadKey } from "./key-source";
import { verifyKey } from "./key-binding";
import { workspaceCrypto } from "./protection";
import { CrmError, requireWorkspace, validateContact } from "./validation";

async function bootstrap(db: PGlite, key: Buffer) {
  // Each migration runs atomically on both fresh and existing databases.
  for (const [table, file] of [
    ["crm.workspace", "001-crm.sql"],
    ["iam.account", "002-access.sql"],
    ["crm.integration", "003-integrations.sql"],
    ["iam.agency_owner", "004-portfolio.sql"],
    ["iam.staff", "005-staff.sql"],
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
  await db.transaction((tx) => verifyKey(tx, key));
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
  const db = new PGlite(path.join(directory, "pgdata"));
  try {
    await bootstrap(db, key);
  } catch (error) {
    await db.close();
    throw error;
  }

  const identity = workspaceCrypto(key, "groovy.identity.v1");
  const session = (token: string, body?: unknown) =>
    sessionRequest(db, key, identity, directory, token, body);

  async function withAgencySession<T>(
    token: string,
    action: string,
    use: (
      tx: Transaction,
      user: Awaited<ReturnType<typeof profile>>,
      requestId: string,
    ) => Promise<T>,
  ) {
    const requestId = randomUUID();
    let actor: string | undefined;
    try {
      return await db.transaction(async (tx) => {
        const user = await profile(tx, identity, token);
        actor = user.id;
        return use(tx, user, requestId);
      });
    } catch (error) {
      if (error instanceof CrmError && error.status === 403)
        await db.transaction((tx) =>
          audit(tx, requestId, action, error.code, actor),
        );
      throw error;
    }
  }

  function create(token: string, body: unknown) {
    return withAgencySession(token, "portfolio.create", async (tx, user, requestId) => {
      const result = await provision(tx, identity, user, body);
      await audit(
        tx,
        requestId,
        "portfolio.create",
        result.replay ? "replay" : "ok",
        user.id,
        result.workspaceId,
      );
      return result;
    });
  }

  function staff(token: string, body: unknown) {
    return withAgencySession(token, "agency.staff", async (tx, user, requestId) => {
      const result = await staffRequest(tx, identity, user.id, requestId, body);
      await audit(tx, requestId, "agency.staff", "ok", user.id);
      return result;
    });
  }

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
          const direct = await team(tx, identity, id, scope.actor, body);
          const { rows } = await tx.query<{
            id: string;
            email_enc: Uint8Array;
            role: string;
          }>(
            `
            SELECT f.id,f.email_enc,x.role FROM iam.assignment x JOIN iam.staff f ON f.id=x.staff_id
            JOIN iam.account a ON a.id=f.user_id
            WHERE x.workspace_id=$1 AND NOT f.revoked AND NOT a.disabled ORDER BY f.created_at,f.id`,
            [id],
          );
          return {
            ...direct,
            assigned: rows.map((row) => ({
              id: row.id,
              role: row.role,
              email: identity.open(row.id, "staff.email", row.email_enc),
            })),
          };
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

  return {
    db,
    session,
    manage,
    provision: create,
    staff,
    execute,
    close: () => db.close(),
  };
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
