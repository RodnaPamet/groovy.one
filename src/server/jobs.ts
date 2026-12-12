import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Database, Transaction, JobSummary } from "./types";
import { CrmError } from "./validation";

const review = z.strictObject({
  id: z.uuid(),
  generation: z.int().nonnegative(),
});

export async function operations(
  tx: Transaction,
  workspace: string,
  input?: unknown,
) {
  if (input !== undefined) {
    const parsed = review.safeParse(input);
    if (!parsed.success)
      throw new CrmError(
        400,
        "INVALID_INPUT",
        "Select a paused or failed job.",
      );
    const { id, generation } = parsed.data;
    const result = await tx.query(
      `UPDATE jobs.outbox SET state='queued',due=now(),attempts=0,generation=generation+1,failure=NULL
    WHERE workspace_id=$1 AND id=$2 AND generation=$3 AND state IN ('paused','dead') RETURNING id`,
      [workspace, id, generation],
    );
    if (!result.rows.length)
      throw new CrmError(
        409,
        "JOB_CHANGED",
        "Refresh to review the current job status.",
      );
  }
  const { rows } = await tx.query<JobSummary>(
    `SELECT id,kind,state,attempts,failure,generation,created_at AS "createdAt"
 FROM jobs.outbox WHERE workspace_id=$1 ORDER BY state IN ('paused','dead') DESC, created_at DESC,id LIMIT 100`,
    [workspace],
  );
  return rows;
}

type Lease = { id: string; workspace: string; lease: string };
type Outcome = "temporary" | "permanent" | "done";

async function jobContext<T>(
  db: Database,
  workspace: string,
  use: (tx: Transaction) => Promise<T>,
) {
  return db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE job_user");
    await tx.query(
      `SELECT set_config('app.tenant_id',$1,true),set_config('app.request_id',$2,true),
   set_config('app.job_name','local.audit.v1',true)`,
      [workspace, randomUUID()],
    );
    return use(tx);
  });
}

// A lease authorizes exactly one local receipt. Polling, recovery from process
// loss and replay use the same event ID. No provider request runs here.
export async function claim(db: Database): Promise<Lease | undefined> {
  const workspace = await db.transaction(async (tx) => {
    await tx.exec("SET LOCAL ROLE job_user");
    const {
      rows: [row],
    } = await tx.query<{ workspace: string | null }>(
      "SELECT jobs.next_workspace() AS workspace",
    );
    return row.workspace;
  });
  if (!workspace) return;
  const lease = randomUUID();
  return jobContext(db, workspace, async (tx) => {
    const {
      rows: [job],
    } = await tx.query<{ id: string; state: string }>(
      `
   WITH candidate AS (
    SELECT id, jobs.allowed(actor_id,workspace_id) AS allowed, state='running' AS expired, attempts
    FROM jobs.outbox WHERE workspace_id=$1 AND state IN ('queued','running') AND due<=now()
    ORDER BY due,id FOR UPDATE SKIP LOCKED LIMIT 1
   ), decision AS (
    SELECT *,CASE WHEN NOT allowed THEN 'paused' WHEN attempts>=4 THEN 'dead' ELSE 'running' END AS next FROM candidate
   )
   UPDATE jobs.outbox o SET state=d.next,attempts=o.attempts+(d.next='running')::int,
    lease=CASE WHEN d.next='running' THEN $2::uuid END, due=now()+interval '30 seconds',
    failure=CASE WHEN NOT allowed THEN 'access_changed' WHEN expired THEN 'lease_expired' END
   FROM decision d WHERE o.workspace_id=$1 AND o.id=d.id RETURNING o.id,o.state`,
      [workspace, lease],
    );
    if (job?.state === "running") return { workspace, id: job.id, lease };
  });
}

// Apply bounded jitter to independent workers after a database outage.
// Reset the consecutive failure count on the next successful poll.
export function pollBackoff(failures: number) {
  if (!Number.isSafeInteger(failures) || failures < 1)
    throw new RangeError("Expected a positive failure count");
  const seconds = Math.min(60, 5 * 2 ** Math.min(failures - 1, 4));
  return Math.round(seconds * (900 + Math.random() * 100));
}

export async function finish(db: Database, claim: Lease, outcome: Outcome) {
  const { workspace, id, lease } = claim;
  return jobContext(db, workspace, async (tx) => {
    const args = [workspace, id, lease];
    const {
      rows: [row],
    } = await tx.query<{ allowed: boolean; attempts: number }>(
      `SELECT jobs.allowed(actor_id,workspace_id) AS allowed,attempts FROM jobs.outbox
   WHERE workspace_id=$1 AND id=$2 AND lease=$3 AND state='running' AND due>clock_timestamp() FOR UPDATE`,
      args,
    );
    if (!row) return false;
    const state = !row.allowed
      ? "paused"
      : outcome === "done"
        ? "done"
        : outcome === "permanent" || row.attempts >= 4
          ? "dead"
          : "queued";
    if (state === "done") {
      await tx.query("SELECT set_config('app.lease',$1,true)", [lease]);
      await tx.query(
        `INSERT INTO jobs.receipt(workspace_id,event_id,consumer)
    VALUES($1,$2,'local.audit.v1') ON CONFLICT DO NOTHING`,
        [workspace, id],
      );
    }
    await tx.query(
      `UPDATE jobs.outbox SET state=$4,lease=NULL,failure=$5,
    due=now()+make_interval(secs=>$6) WHERE workspace_id=$1 AND id=$2 AND lease=$3`,
      [
        ...args,
        state,
        !row.allowed ? "access_changed" : outcome === "done" ? null : outcome,
        2 ** row.attempts + Math.random(),
      ],
    );
    return true;
  });
}

// Do not copy raw driver errors into job history. Constraint and data
// violations require review. Connection/transaction errors may be retried.
export function classifyFailure(error: unknown): Outcome {
  if (
    !(error instanceof Error) ||
    !("code" in error) ||
    typeof error.code !== "string"
  )
    return "permanent";
  const code = error.code;
  if (
    code.startsWith("08") ||
    code.startsWith("40") ||
    code.startsWith("53") ||
    code === "55P03" ||
    code === "57P01" ||
    code === "ECONNRESET" ||
    code === "ETIMEDOUT"
  )
    return "temporary";
  return "permanent";
}

export async function processOne(db: Database) {
  const lease = await claim(db);
  if (!lease) return "idle";
  try {
    return (await finish(db, lease, "done")) ? "completed" : "stale";
  } catch (error) {
    const failure = classifyFailure(error);
    return (await finish(db, lease, failure)) ? failure : "stale";
  }
}
