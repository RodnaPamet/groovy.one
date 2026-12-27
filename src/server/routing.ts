import { z } from "zod";
import type { Transaction } from "./types";
import type { WorkspaceCrypto } from "./protection";
import { workday, localDay, workPeople } from "./workday";
import { pipelines } from "./pipelines";
import { CrmError } from "./validation";

export const configureRoute = z
  .strictObject({
    action: z.literal("configureRoute"),
    revision: z.int().nonnegative(),
    roster: z
      .array(z.uuid().toLowerCase())
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length),
    start: z.int().min(0).max(23),
    end: z.int().min(1).max(24),
    minutes: z.int().min(1).max(1440),
  })
  .refine((row) => row.end > row.start);
type Config = z.infer<typeof configureRoute>;
type Rule = Omit<Config, "action"> & { cursor_id: string | null; zone: string };
type Claim = {
  receipt_id: string;
  owner_id: string | null;
  due_at: Date;
  reason: string | null;
  assigned_at: Date | null;
  deal_id: string | null;
  alerted_at: Date | null;
};

export function nextOwner(rule: Rule, people: Map<string, string>, now: Date) {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: rule.zone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  if (hour < rule.start || hour >= rule.end)
    return { reason: "closed" } as const;
  const { roster, cursor_id } = rule;
  const start = roster.indexOf(cursor_id ?? "") + 1;
  const owner = [...roster.slice(start), ...roster.slice(0, start)].find((id) =>
    people.has(id),
  );
  return owner ? { owner } : { reason: "empty" };
}

// The caller holds the exclusive workspace identity lock for classification,
// round-robin selection, task creation and claim recording.
export async function routing(
  tx: Transaction,
  w: string,
  actor: string,
  key: WorkspaceCrypto,
  identity: WorkspaceCrypto,
  cmd: Config | { action: string },
) {
  const people = await workPeople(tx, w, actor, "admin", identity);
  const [rule] = (
    await tx.query<Rule>(
      `
 SELECT w.time_zone AS zone,coalesce(r.start_hour,0) AS start,coalesce(r.end_hour,24) AS "end",
 coalesce(r.minutes,60) AS minutes,coalesce(r.roster,'{}') AS roster,coalesce(r.revision,0) AS revision,r.cursor_id
 FROM crm.workspace w LEFT JOIN crm.lead_route r USING(workspace_id) WHERE w.workspace_id=$1`,
      [w],
    )
  ).rows;
  if ("revision" in cmd) {
    if (
      cmd.revision !== rule.revision ||
      cmd.roster.some((id) => !people.has(id))
    )
      throw new CrmError(
        409,
        "STALE_ROSTER",
        "Refresh the roster and choose current team members.",
      );
    await tx.query(
      `INSERT INTO crm.lead_route(workspace_id,roster,start_hour,end_hour,minutes,revision)
    VALUES($1,$2,$3,$4,$5,1) ON CONFLICT(workspace_id) DO UPDATE SET roster=$2,start_hour=$3,end_hour=$4,minutes=$5,revision=crm.lead_route.revision+1`,
      [w, cmd.roster, cmd.start, cmd.end, cmd.minutes],
    );
    Object.assign(rule, {
      start: cmd.start,
      end: cmd.end,
      minutes: cmd.minutes,
      roster: cmd.roster,
      revision: cmd.revision + 1,
    });
  }
  const claims = new Map(
    (
      await tx.query<Claim>(
        "SELECT * FROM crm.lead_claim WHERE workspace_id=$1",
        [w],
      )
    ).rows.map((c) => [c.receipt_id, c]),
  );
  const now = new Date();
  async function claim(
    receipt: string,
    received: Date,
    contact: string,
    decision: string,
  ) {
    const previous = claims.get(receipt);
    if (
      previous?.assigned_at ||
      !["process", "resolve", "retry"].includes(cmd.action) ||
      (previous && cmd.action !== "retry")
    )
      return previous;
    const due =
      previous?.due_at ?? new Date(received.getTime() + rule.minutes * 60000);
    const { owner, reason } =
      process.env.GROOVY_PIPELINE_READ_ONLY === "1"
        ? { owner: undefined, reason: "paused" }
        : nextOwner(rule, people, now);
    if (!owner) {
      if (previous) return previous;
      return (
        await tx.query<Claim>(
          `INSERT INTO crm.lead_claim(workspace_id,receipt_id,contact_id,due_at,alerted_at,reason)
       VALUES($1,$2,$3,$4,clock_timestamp(),$5) RETURNING *`,
          [w, receipt, contact, due.toISOString(), reason],
        )
      ).rows[0];
    }
    let deal: string;
    if (decision === "new") {
      const [primary] = (
        await tx.query<{ id: string }>(
          "SELECT id FROM crm.opportunity WHERE workspace_id=$1 AND contact_id=$2 AND is_primary",
          [w, contact],
        )
      ).rows;
      deal = primary.id;
    } else {
      const result = (await pipelines(tx, w, actor, "admin", key, {
        action: "createDeal",
        contactId: contact,
        title: "Hosted inquiry",
        stageId: "new",
        amountMinor: 0,
        currency: "USD",
        probability: 0,
      })) as { id: string };
      deal = result.id;
    }
    await tx.query(
      "UPDATE crm.opportunity SET owner_id=$3 WHERE workspace_id=$1 AND id=$2",
      [w, deal, owner],
    );
    await workday(tx, w, actor, "admin", key, identity, {
      action: "create",
      contactId: contact,
      dealId: deal,
      origin: receipt,
      title: "Respond to hosted inquiry",
      owner,
      due: localDay(rule.zone, due),
    });
    await tx.query(
      "UPDATE crm.lead_route SET cursor_id=$2 WHERE workspace_id=$1",
      [w, owner],
    );
    rule.cursor_id = owner;
    return (
      await tx.query<Claim>(
        `INSERT INTO crm.lead_claim(workspace_id,receipt_id,contact_id,due_at,deal_id,owner_id,assigned_at)
      VALUES($1,$2,$3,$4,$5,$6,clock_timestamp()) ON CONFLICT(workspace_id,receipt_id)
      DO UPDATE SET deal_id=$5,owner_id=$6,assigned_at=clock_timestamp(),reason=NULL RETURNING *`,
        [w, receipt, contact, due.toISOString(), deal, owner],
      )
    ).rows[0];
  }
  return { settings: { ...rule, people: Object.fromEntries(people) }, claim };
}
