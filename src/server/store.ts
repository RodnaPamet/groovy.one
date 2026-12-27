import { forms, intake } from "./forms";
import { workday } from "./workday";
import { pipelines } from "./pipelines";
import { preferences } from "./preferences";
import { importContacts, lockIdentities } from "./imports";
import { recordRequest } from "./records";
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Database, Transaction } from "./types";
import { postgres, checkLogin } from "./postgres";
import { digest } from "./credentials";
import { audit, profile, sessionRequest } from "./identity";
import { supportRequest } from "./support";
import { operations } from "./jobs";
import { staffRequest } from "./staff";
import { team } from "./team";
import { runwayRequest } from "./runway";
import { integrations } from "./integrations";
import type { Workspace } from "./types";
import { crmRepository } from "./crm";
import { provision } from "./portfolio";
import { loadKey } from "./key-source";
import { verifyKey } from "./key-binding";
import { backfillPhones, migrateKeys } from "./key-migration";
import { loadWorkspaceKey } from "./workspace-keys";
import { workspaceCrypto } from "./protection";
import { CrmError, requireWorkspace, validateContact } from "./validation";

export async function bootstrap(db: Database, key: Buffer) {
  // Each migration runs atomically on both fresh and existing databases.
  for (const [table, file] of [
    ["crm.workspace", "001-crm.sql"],
    ["iam.account", "002-access.sql"],
    ["crm.integration", "003-integrations.sql"],
    ["iam.agency_owner", "004-portfolio.sql"],
    ["iam.staff", "005-staff.sql"],
    ["crm.session_scope(text)", "006-pools.sql"],
    ["jobs.outbox", "007-outbox.sql"],
    ["iam.support_grant", "008-support.sql"],
  ]) {
    const check = await db.query<{ pending: boolean }>(
      table.includes("(")
        ? "SELECT to_regprocedure($1) IS NULL AS pending"
        : "SELECT to_regclass($1) IS NULL AS pending",
      [table],
    );
    if (check.rows[0].pending) {
      const sql = await readFile(path.join(process.cwd(), "db", file), "utf8");
      await db.transaction((tx) => tx.exec(sql));
    }
  }
  await db.transaction(async (tx) => {
    const {
      rows: [state],
    } = await tx.query<{ pending: boolean }>(
      "SELECT to_regclass('crm.workspace_key') IS NULL AS pending",
    );
    await verifyKey(tx, key, !state.pending);
    if (state.pending) {
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "009-workspace-keys.sql"),
          "utf8",
        ),
      );
      await migrateKeys(tx, key);
    }
    const checks = await tx.query(
      "SELECT FROM pg_class WHERE oid=to_regclass('crm.integration_probe')",
    );
    if (!checks.rows.length) {
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "010-integration-probes.sql"),
          "utf8",
        ),
      );
    }
    const runway = await tx.query(
      "SELECT FROM pg_constraint WHERE conrelid='crm.integration'::regclass AND conname='integration_provider_v11'",
    );
    if (!runway.rows.length) {
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "011-runway.sql"),
          "utf8",
        ),
      );
    }
    const fence = await tx.query(
      "SELECT to_regprocedure('crm.check_generation()') IS NULL AS pending",
    );
    if (fence.rows[0].pending) {
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "012-generation-fence.sql"),
          "utf8",
        ),
      );
    }
    const records = await tx.query(
      "SELECT to_regclass('crm.record_item') IS NULL AS pending",
    );
    if (records.rows[0].pending) {
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "013-records.sql"),
          "utf8",
        ),
      );
      await backfillPhones(tx, key);
    }
    const imports = await tx.query(
      "SELECT to_regclass('crm.import_entry') IS NULL AS pending",
    );
    if (imports.rows[0].pending)
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "014-imports.sql"),
          "utf8",
        ),
      );
    const preferences = await tx.query(
      "SELECT to_regclass('crm.preference_event') IS NULL AS pending",
    );
    if (preferences.rows[0].pending)
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "015-preferences.sql"),
          "utf8",
        ),
      );
    const disposition = await tx.query(
      "SELECT to_regclass('crm.disposition') IS NULL AS pending",
    );
    if (disposition.rows[0].pending)
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "016-disposition.sql"),
          "utf8",
        ),
      );
    const pipeline = await tx.query(
      "SELECT to_regclass('crm.pipeline') IS NULL AS pending",
    );
    if (pipeline.rows[0].pending)
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "017-pipelines.sql"),
          "utf8",
        ),
      );
    const workday = await tx.query(
      "SELECT to_regclass('crm.work_revision') IS NULL AS pending",
    );
    if (workday.rows[0].pending)
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "018-workday.sql"),
          "utf8",
        ),
      );
    const replay = await tx.query(
      "SELECT to_regclass('crm.stage_replay') IS NULL AS pending",
    );
    if (replay.rows[0].pending)
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "019-stage-recovery.sql"),
          "utf8",
        ),
      );
    const hosted = await tx.query(
      "SELECT to_regclass('crm.hosted_form') IS NULL AS pending",
    );
    if (hosted.rows[0].pending)
      await tx.exec(
        await readFile(path.join(process.cwd(), "db", "020-forms.sql"), "utf8"),
      );
    const inquiries = await tx.query(
      "SELECT to_regclass('crm.inquiry_history') IS NULL AS pending",
    );
    if (inquiries.rows[0].pending)
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "021-inquiries.sql"),
          "utf8",
        ),
      );
    const routing = await tx.query(
      "SELECT to_regclass('crm.lead_claim') IS NULL AS pending",
    );
    if (routing.rows[0].pending)
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "022-routing.sql"),
          "utf8",
        ),
      );
    const screening = await tx.query(
      "SELECT to_regclass('crm.intake_window') IS NULL AS pending",
    );
    if (screening.rows[0].pending)
      await tx.exec(
        await readFile(
          path.join(process.cwd(), "db", "023-intake.sql"),
          "utf8",
        ),
      );
  });
  // Never leave bootstrap privileges active for an accidental unscoped query.
  await db.exec("SET ROLE app_user");
}

type Scope = { id: string; actor: string; workspaces: Workspace[] };
type Access = Workspace["role"];

export async function inWorkspace<T>(
  db: Database,
  token: string,
  requested: string,
  use: (tx: Transaction, scope: Scope) => Promise<T>,
  required: Access = "viewer",
  action = "crm.read",
  identityDb: Database = db,
) {
  const requestId = randomUUID();
  let actor: string | undefined;
  try {
    return await db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE app_user");
      const {
        rows: [user],
      } = await tx.query<{ id: string; workspaces: Workspace[] }>(
        "SELECT actor AS id,workspaces FROM crm.session_scope($1)",
        [digest(token)],
      );
      if (!user)
        throw new CrmError(
          401,
          "UNAUTHENTICATED",
          "Sign in to open your workspace.",
        );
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
      const result = await use(tx, {
        id,
        actor: user.id,
        workspaces: user.workspaces,
      });
      if (action !== "crm.read") {
        await tx.exec("SET LOCAL ROLE app_user");
        await tx.query("SELECT crm.record_action($1)", [action]);
      }
      return result;
    });
  } catch (error) {
    if (error instanceof CrmError && error.status === 403) {
      // Only identifiers from the directory belong in a denial log.
      await identityDb.transaction((tx) =>
        audit(tx, requestId, action, error.code, actor),
      );
    }
    throw error;
  }
}

export async function openStore(
  directory: string,
  appUrl?: string,
  identityUrl?: string,
) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const key = await loadKey(directory);
  if (appUrl !== undefined || identityUrl !== undefined) {
    if (!appUrl || !identityUrl)
      throw Error("Both PostgreSQL runtime URLs are required");
    const app = postgres(appUrl),
      accounts = postgres(identityUrl);
    try {
      await checkLogin(app, "groovy_app");
      await checkLogin(accounts, "groovy_identity");
      await accounts.transaction(async (tx) => {
        await tx.exec("SET LOCAL ROLE access_user");
        await verifyKey(tx, key, true);
      });
      return createStore(directory, key, accounts, app);
    } catch (error) {
      await Promise.all([app.close(), accounts.close()]);
      throw error;
    }
  }
  const db = new PGlite(path.join(directory, "pgdata"));
  try {
    await bootstrap(db, key);
  } catch (error) {
    await db.close();
    throw error;
  }

  return createStore(directory, key, db, db);
}

function createStore(
  directory: string,
  key: Buffer,
  db: Database,
  app: Database,
) {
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
      if (
        error instanceof CrmError &&
        (error.status === 403 || action === "support.access")
      )
        await db.transaction((tx) =>
          audit(tx, requestId, action, error.code, actor),
        );
      throw error;
    }
  }

  function create(token: string, body: unknown) {
    return withAgencySession(
      token,
      "portfolio.create",
      async (tx, user, requestId) => {
        const result = await provision(tx, identity, key, user, body);
        await audit(
          tx,
          requestId,
          "portfolio.create",
          result.replay ? "replay" : "ok",
          user.id,
          result.workspaceId,
        );
        return result;
      },
    );
  }

  function staff(token: string, body: unknown) {
    return withAgencySession(
      token,
      "agency.staff",
      async (tx, user, requestId) => {
        const result = await staffRequest(
          tx,
          identity,
          user.id,
          requestId,
          body,
        );
        await audit(tx, requestId, "agency.staff", "ok", user.id);
        return result;
      },
    );
  }

  async function manage(
    token: string,
    id: string,
    area:
      | "preferences"
      | "imports"
      | "pipelines"
      | "workday"
      | "forms"
      | "records"
      | "team"
      | "integrations"
      | "runway"
      | "jobs",
    body?: unknown,
  ) {
    if (area === "imports" || area === "preferences")
      return inWorkspace(
        app,
        token,
        id,
        async (tx, scope) => {
          await lockIdentities(tx, id, true);
          const records = await loadWorkspaceKey(tx, key, id, "records");
          return area === "imports"
            ? importContacts(tx, id, scope.actor, records, body, key)
            : preferences(tx, id, scope.actor, records, body, key);
        },
        "admin",
        area === "imports" ? "imports.access" : "preferences.access",
        db,
      );
    if (area === "forms")
      return inWorkspace(
        db,
        token,
        id,
        async (tx, scope) => {
          await lockIdentities(tx, id, true);
          return forms(tx, id, key, body, scope.actor, identity);
        },
        "admin",
        "forms.manage",
        db,
      );
    if (area === "workday")
      return inWorkspace(
        db,
        token,
        id,
        async (tx, scope) => {
          await lockIdentities(tx, id, true);
          return workday(
            tx,
            id,
            scope.actor,
            scope.workspaces.find((w) => w.id === id)!.role,
            await loadWorkspaceKey(tx, key, id, "records"),
            identity,
            body,
          );
        },
        "viewer",
        "workday.access",
        db,
      );
    if (area === "pipelines")
      return inWorkspace(
        app,
        token,
        id,
        async (tx, scope) => {
          await lockIdentities(tx, id, true);
          return pipelines(
            tx,
            id,
            scope.actor,
            scope.workspaces.find((w) => w.id === id)!.role,
            await loadWorkspaceKey(tx, key, id, "records"),
            body,
          );
        },
        "viewer",
        "pipelines.access",
        db,
      );
    if (area === "records")
      return inWorkspace(
        app,
        token,
        id,
        async (tx, scope) => {
          if (["add", "remove"].includes((body as { action: string })?.action))
            await lockIdentities(tx, id);
          return recordRequest(
            tx,
            id,
            scope.actor,
            scope.workspaces.find((w) => w.id === id)!.role,
            await loadWorkspaceKey(tx, key, id, "records"),
            body,
          );
        },
        "viewer",
        "records.access",
        db,
      );
    if (area === "integrations" || area === "runway") {
      const handle = area === "runway" ? runwayRequest : integrations;
      return handle(
        (action, use) =>
          inWorkspace(
            app,
            token,
            id,
            async (tx, scope) =>
              use(
                tx,
                scope.actor,
                await loadWorkspaceKey(tx, key, scope.id, "integration"),
              ),
            "admin",
            action,
            db,
          ),
        id,
        body,
      );
    }
    return inWorkspace(
      area === "team" ? db : app,
      token,
      id,
      async (tx, scope) => {
        if (area === "jobs") return operations(tx, id, body);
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
      },
      "admin",
      area + (body === undefined ? ".read" : ".change"),
      db,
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
        app,
        token,
        id,
        async (tx, scope) => {
          if (method !== "GET") await lockIdentities(tx, scope.id);
          const repository = crmRepository(
            tx,
            scope.id,
            await loadWorkspaceKey(tx, key, scope.id, "records"),
          );
          if (method !== "GET")
            await repository.save(
              method === "POST"
                ? validateContact(body, false)
                : validateContact(body, true),
              new Date(),
              scope.actor,
            );
          return repository.snapshot(scope.workspaces);
        },
        method === "GET" ? "viewer" : "editor",
        method === "GET"
          ? "crm.read"
          : method === "POST"
            ? "crm.create"
            : "crm.edit",
        db,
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
    intake: (id: string, body: unknown) =>
      app.transaction((tx) => intake(tx, key, id, body)),
    support: (token: string, body: unknown) =>
      withAgencySession(token, "support.access", (tx, user, rid) =>
        supportRequest(tx, key, user, rid, body),
      ),
    provision: create,
    staff,
    execute,
    close: async () => {
      await db.close();
      if (db !== app) await app.close();
    },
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
    process.env.GROOVY_APP_URL,
    process.env.GROOVY_IDENTITY_URL,
  );
  return runtime.groovyStore;
}
