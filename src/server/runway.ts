import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { gen45, runway } from "../../tools/contract-lab/src/runway.mjs";
import type { IntegrationScope } from "./integrations";
import { CrmError } from "./validation";

const prompt = z.string().max(1000).regex(/\S/);
const commands = z
  .discriminatedUnion("action", [
    z.strictObject({ action: z.literal("quote"), prompt }),
    z.strictObject({
      action: z.literal("submit"),
      prompt,
      approveCredits: z.literal(60),
      expiresAt: z.number().int().positive(),
      approval: z.string().regex(/^[0-9a-f]{64}$/),
    }),
    z.strictObject({ action: z.literal("refresh") }),
  ])
  .optional();
const settings = z.strictObject({
  workspace: z.string().min(1),
  slot: z.uuid(),
  secret: z.string().regex(/^[!-~]{16,512}$/),
});
type Job = {
  state: "unknown" | "running" | "failed" | "canceled" | "succeeded";
  task_enc: Uint8Array | null;
};
export type RunwayView =
  | { state: "disabled" | "available" }
  | { state: "quote"; expiresAt: number; approval: string; credits: number }
  | { state: Job["state"]; task: string | null };

function conflict(): never {
  throw new CrmError(
    409,
    "RUNWAY_CONFLICT",
    "The approval expired, changed or was already used. Check the current task.",
  );
}

// A server operator can authorize one attempt for one workspace. Demo credentials
// and connection health can never enable this independent, paid pilot.
export async function runwayRequest(
  scope: IntegrationScope,
  workspace: string,
  body?: unknown,
): Promise<RunwayView> {
  const env = settings.safeParse({
    workspace: process.env.GROOVY_RUNWAY_WORKSPACE,
    slot: process.env.GROOVY_RUNWAY_SLOT,
    secret: process.env.RUNWAYML_API_SECRET,
  });
  const result = await scope("runway.review", async (tx, actor, crypto) => {
    if (!env.success || env.data.workspace !== workspace)
      return { state: "disabled" } as const;
    const parsed = commands.safeParse(body);
    if (!parsed.success)
      throw new CrmError(
        400,
        "INVALID_RUNWAY",
        "Use a valid prompt and Runway action.",
      );
    const cmd = parsed.data;
    const { slot, secret } = env.data;
    const keys = [workspace, slot];
    const {
      rows: [job],
    } = await tx.query<Job>(
      "SELECT state,task_enc FROM crm.runway_render WHERE workspace_id=$1 AND slot=$2",
      keys,
    );
    if (!cmd) {
      if (!job) return { state: "available" } as const;
      const task = job.task_enc
        ? crypto.open(slot, "integration.runway.task", job.task_enc)
        : null;
      return { state: job.state, task };
    }
    if (cmd.action === "refresh") {
      const {
        rows: [pending],
      } = await tx.query<{ task_enc: Uint8Array }>(
        `UPDATE crm.runway_render SET checked_at=clock_timestamp()
         WHERE workspace_id=$1 AND slot=$2 AND state='running'
           AND checked_at <= clock_timestamp()-interval '5 seconds' RETURNING task_enc`,
        keys,
      );
      if (!pending)
        throw new CrmError(
          429,
          "RUNWAY_WAIT",
          "Only running tasks can be checked. Wait five seconds between checks.",
        );
      return {
        state: "poll",
        slot,
        secret,
        task: crypto.open(slot, "integration.runway.task", pending.task_enc),
      } as const;
    }
    if (job && cmd.action === "quote") conflict();
    const expiresAt =
      cmd.action === "quote" ? Date.now() + 300000 : cmd.expiresAt;
    const approval = createHmac("sha256", secret)
      .update(
        JSON.stringify([
          "groovy.runway.v1",
          workspace,
          actor,
          slot,
          gen45(cmd.prompt),
          60,
          expiresAt,
        ]),
      )
      .digest("hex");
    if (cmd.action === "quote")
      return { state: "quote", expiresAt, approval, credits: 60 } as const;
    if (
      expiresAt <= Date.now() ||
      !timingSafeEqual(Buffer.from(approval), Buffer.from(cmd.approval))
    )
      conflict();
    // Commit before network I/O. There is deliberately no reset or replay path.
    const claim = await tx.query(
      `INSERT INTO crm.runway_render(workspace_id,slot,actor_id,approval)
       VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING slot`,
      [...keys, actor, approval],
    );
    if (!claim.rows.length) conflict();
    return { state: "dispatch", slot, secret, prompt: cmd.prompt } as const;
  });
  if (result.state !== "dispatch" && result.state !== "poll") return result;
  const { slot, secret } = result;
  const api = runway(secret, fetch);
  if (result.state === "dispatch") {
    const reply = await api.submit(result.prompt);
    if (reply.state === "unknown") return { state: "unknown", task: null };
    return scope("runway.accepted", async (tx, _actor, crypto) => {
      await tx.query(
        `UPDATE crm.runway_render SET state='running',task_enc=$3,checked_at=clock_timestamp()
         WHERE workspace_id=$1 AND slot=$2 AND state='unknown'`,
        [
          workspace,
          slot,
          crypto.seal(slot, "integration.runway.task", reply.id),
        ],
      );
      return { state: "running", task: reply.id };
    });
  }
  const state = await api.poll(result.task).catch(() => {
    throw new CrmError(
      502,
      "RUNWAY_STATUS",
      "Task status unavailable. Check again later.",
    );
  });
  return scope("runway.checked", async (tx) => {
    const {
      rows: [saved],
    } = await tx.query<Pick<Job, "state">>(
      `UPDATE crm.runway_render SET state=CASE WHEN state='running' THEN $3 ELSE state END
       WHERE workspace_id=$1 AND slot=$2 RETURNING state`,
      [workspace, slot, state],
    );
    return { state: saved.state, task: result.task };
  });
}
