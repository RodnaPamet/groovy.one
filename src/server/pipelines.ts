import { randomUUID } from "node:crypto";
import { z } from "zod";
import { crmRepository } from "./crm";
import type { WorkspaceCrypto } from "./protection";
import type { Transaction, Workspace } from "./types";
import { CrmError } from "./validation";

const id = z.uuid().toLowerCase();
const stageId = z.string().min(1).max(40);
const commands = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("board") }),
  z.strictObject({ action: z.literal("list"), contactId: id }),
  z.strictObject({
    action: z.literal("createPipeline"),
    name: z.enum(["Renewals", "Services", "Expansion"]),
  }),
  z.strictObject({
    action: z.literal("createDeal"),
    contactId: id,
    title: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(/^[^\x00-\x1f]+$/),
    stageId,
    amountMinor: z.int().min(0).max(99999999999),
    currency: z.enum(["USD", "GBP", "EUR", "JPY", "KWD"]),
    probability: z.int().min(0).max(100),
    expectedClose: z.iso
      .date()
      .refine((v) => !v.startsWith("0000"))
      .optional(),
  }),
  z.strictObject({
    action: z.literal("move"),
    id,
    version: z.int().positive(),
    stageId,
    lossReason: z.enum(["price", "timing", "competitor", "other"]).optional(),
  }),
  z.strictObject({
    action: z.literal("retire"),
    stageId,
    replacementId: stageId.optional(),
  }),
]);
type Stage = {
  id: string;
  pipeline_id: string;
  name: string;
  status: "open" | "won" | "lost";
  pipeline: string;
};
type Deal = {
  id: string;
  stage_id: string;
  contact_id: string;
  version: number;
  is_primary: boolean;
  title_enc: Uint8Array;
  value_cents: bigint;
  currency: string;
  owner_id: string | null;
  probability: number;
  expected_close: string | null;
  loss_reason: string | null;
};
function conflict(): never {
  throw new CrmError(
    409,
    "DEAL_CONFLICT",
    "Refresh and check the deal version, stage and mapping.",
  );
}
function missing(): never {
  throw new CrmError(404, "NOT_FOUND", "Contact, deal or stage not found.");
}
// The caller takes the same exclusive workspace lock as import and erasure.
export async function pipelines(
  tx: Transaction,
  w: string,
  actor: string,
  role: Workspace["role"],
  key: WorkspaceCrypto,
  body: unknown,
) {
  const parsed = commands.safeParse(body);
  if (!parsed.success)
    throw new CrmError(400, "INVALID_INPUT", "Invalid pipeline command.");
  const cmd = parsed.data;
  if (
    (role === "viewer" && !["board", "list"].includes(cmd.action)) ||
    (["createPipeline", "retire"].includes(cmd.action) && role !== "admin")
  )
    throw new CrmError(
      403,
      "ACCESS_DENIED",
      "Your role does not allow this action.",
    );
  const { rows: stages } = await tx.query<Stage>(
    `SELECT s.id,s.pipeline_id,s.name,s.status,p.name AS pipeline
 FROM crm.stage s JOIN crm.pipeline p ON p.workspace_id=s.workspace_id AND p.id=s.pipeline_id
 WHERE s.workspace_id=$1 AND NOT s.retired ORDER BY p.name,s.position`,
    [w],
  );
  function stage(id: string) {
    return stages.find((s) => s.id === id) ?? missing();
  }
  if (cmd.action === "createPipeline") {
    if (stages.some((s) => s.pipeline === cmd.name)) conflict();
    const pipeline = randomUUID();
    await tx.query("INSERT INTO crm.pipeline VALUES ($1,$2,$3)", [
      w,
      pipeline,
      cmd.name,
    ]);
    for (const [position, name] of [
      "Discovery",
      "Review",
      "Won",
      "Lost",
    ].entries())
      await tx.query(
        "INSERT INTO crm.stage(workspace_id,id,name,position,pipeline_id,status) VALUES ($1,$2,$3,$4,$5,$6)",
        [
          w,
          randomUUID(),
          name,
          position,
          pipeline,
          position < 2 ? "open" : name.toLowerCase(),
        ],
      );
    return { pipeline };
  }
  if (
    "contactId" in cmd &&
    !(
      await tx.query(
        "SELECT FROM crm.contact WHERE workspace_id=$1 AND id=$2",
        [w, cmd.contactId],
      )
    ).rows.length
  )
    missing();
  async function deals(
    filter: "o.contact_id" | "o.workspace_id" | "o.id" | "o.stage_id",
    value: string,
  ) {
    return (
      await tx.query<Deal>(
        `SELECT o.*,o.expected_close::text AS expected_close,CASE WHEN o.is_primary THEN c.version ELSE o.deal_version END AS version
 FROM crm.opportunity o JOIN crm.contact c ON c.workspace_id=o.workspace_id AND c.id=o.contact_id
 WHERE o.workspace_id=$1 AND ${filter}=$2 ORDER BY o.is_primary DESC,o.id`,
        [w, value],
      )
    ).rows;
  }
  if (cmd.action === "list" || cmd.action === "board")
    return {
      workspaceId: w,
      role,
      stages,
      deals: (
        await (cmd.action === "board"
          ? deals("o.workspace_id", w)
          : deals("o.contact_id", cmd.contactId))
      ).map((row) => {
        const { status, pipeline_id } = stage(row.stage_id);
        return {
          id: row.id,
          version: row.version,
          contactId: row.contact_id,
          primary: row.is_primary,
          title: key.open(row.id, "opportunity.title", row.title_enc),
          amountMinor: Number(row.value_cents),
          currency: row.currency,
          ownerId: row.owner_id,
          expectedClose: row.expected_close,
          probability:
            status === "won" ? 100 : status === "lost" ? 0 : row.probability,
          status,
          lossReason: row.loss_reason,
          stageId: row.stage_id,
          pipelineId: pipeline_id,
        };
      }),
    };
  const target = stage(cmd.stageId);
  async function visit(
    id: string,
    contact: string,
    version: number,
    from: string | null,
    to: string,
  ) {
    await tx.query(
      "INSERT INTO crm.stage_change(workspace_id,opportunity_id,version,from_stage,to_stage) VALUES($1,$2,$3,$4,$5)",
      [w, id, version, from, to],
    );
    await tx.query(
      `INSERT INTO jobs.outbox(workspace_id,kind,contact_id,opportunity_id,revision,actor_id,request_id)
 VALUES($1,'opportunity.stage_entered',$2,$3,$4,$5,current_setting('app.request_id')::uuid)`,
      [w, contact, id, version, actor],
    );
    return { id, version };
  }
  if (cmd.action === "createDeal") {
    if (target.status !== "open") conflict();
    const id = randomUUID();
    await tx.query(
      `INSERT INTO crm.opportunity(workspace_id,id,contact_id,stage_id,title_enc,value_cents,is_primary,owner_id,currency,probability,expected_close)
 VALUES($1,$2,$3,$4,$5,$6,false,$7,$8,$9,$10)`,
      [
        w,
        id,
        cmd.contactId,
        target.id,
        key.seal(id, "opportunity.title", cmd.title),
        cmd.amountMinor,
        actor,
        cmd.currency,
        cmd.probability,
        cmd.expectedClose ?? null,
      ],
    );
    return visit(id, cmd.contactId, 1, null, target.id);
  }
  async function move(row: Deal, to: Stage, reason: string | null) {
    if (row.is_primary) {
      await crmRepository(tx, w, key).save(
        { id: row.contact_id, version: row.version, stageId: to.id },
        new Date(),
        actor,
      );
      return { id: row.id, version: row.version + 1 };
    }
    await tx.query(
      "UPDATE crm.opportunity SET stage_id=$3,deal_version=deal_version+1,loss_reason=$4 WHERE workspace_id=$1 AND id=$2",
      [w, row.id, to.id, reason],
    );
    return visit(row.id, row.contact_id, row.version + 1, row.stage_id, to.id);
  }
  if (cmd.action === "move") {
    const [row] = await deals("o.id", cmd.id);
    if (!row) missing();
    if (
      row.version !== cmd.version ||
      row.stage_id === target.id ||
      stage(row.stage_id).pipeline_id !== target.pipeline_id ||
      (target.status === "lost") !== Boolean(cmd.lossReason)
    )
      conflict();
    return move(row, target, cmd.lossReason ?? null);
  }
  // Keep the contact editor's fixed Sales taxonomy and all terminal states.
  if (target.pipeline_id === "sales" || target.status !== "open") conflict();
  const replacement = stages.find(
    (s) =>
      s.id !== target.id &&
      s.pipeline_id === target.pipeline_id &&
      s.status === target.status &&
      (!cmd.replacementId || s.id === cmd.replacementId),
  );
  const affected = await deals("o.stage_id", target.id);
  if (!replacement || (affected.length && !cmd.replacementId)) conflict();
  for (const row of affected) await move(row, replacement, row.loss_reason);
  await tx.query(
    "UPDATE crm.stage SET retired=true WHERE workspace_id=$1 AND id=$2",
    [w, target.id],
  );
  return { moved: affected.length };
}
