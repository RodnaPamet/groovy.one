// Offline maintenance only. Never pass a privileged pool into a web process.
import { z } from "zod";
import type { Database } from "./types";
import { inWorkspace } from "./store";
import { verifyKey } from "./key-binding";
import { loadWorkspaceKey } from "./workspace-keys";
import { lockIdentities, marker } from "./imports";
import { openReceipt, type Entry } from "./import-receipt";
import { openPreference, type PreferenceRow } from "./preference-values";
import { openItem, type Row } from "./record-values";
import { pageContacts, crmRepository } from "./crm";
import { CrmError, requireWorkspace } from "./validation";

const command = z.union([
  z.strictObject({
    action: z.enum(["hold", "release", "erase"]),
    contactId: z.uuid().toLowerCase(),
    version: z.int().positive(),
  }),
  z.strictObject({
    action: z.literal("rollback"),
    entryId: z.uuid().toLowerCase(),
  }),
]);
type Result =
  "hold" | "release" | "erased" | "compensated" | "review" | "skipped";
function conflict(message: string): never {
  throw new CrmError(409, "DISPOSITION_CONFLICT", message);
}

export async function maintainContacts(
  db: Database,
  root: Buffer,
  token: string,
  workspace: string,
  body: unknown,
) {
  requireWorkspace(workspace);
  const cmd = command.parse(body);
  return inWorkspace(
    db,
    token,
    workspace,
    async (tx, scope) => {
      await lockIdentities(tx, workspace, true);
      const key = await loadWorkspaceKey(tx, root, workspace, "records");
      const outcomes: { ordinal: number | null; result: Result }[] = [];
      async function record(
        id: string,
        result: Exclude<Result, "skipped">,
        entry?: Entry,
        markers: string[] = [],
      ) {
        // The app pool lacks these maintenance privileges. Authorize while
        // scoped, perform only the fixed scoped writes, then restore app RLS.
        const permitted = await tx.query(
          "SELECT 1 FROM crm.contact WHERE workspace_id=$1 AND id=$2 AND crm.has_access($1,'admin') FOR UPDATE",
          [workspace, id],
        );
        if (!permitted.rows.length) conflict("Contact or grant changed.");
        await tx.exec("SET LOCAL ROLE NONE");
        await verifyKey(tx, root, true);
        if (result === "erased" || result === "compensated") {
          await tx.query(
            "UPDATE crm.form_receipt SET payload_enc=NULL WHERE workspace_id=$1 AND contact_id=$2",
            [workspace, id],
          );
          await tx.query(
            "DELETE FROM crm.record_item WHERE workspace_id=$1 AND contact_id=$2",
            [workspace, id],
          );
          await tx.query(
            "UPDATE crm.contact SET retired=true WHERE workspace_id=$1 AND id=$2",
            [workspace, id],
          );
        }
        await tx.query(
          `INSERT INTO crm.disposition(workspace_id,contact_id,actor_id,kind,entry_id,markers)
   VALUES($1,$2,$3,$4,$5,$6::text[])`,
          [workspace, id, scope.actor, result, entry?.id ?? null, markers],
        );
        await tx.exec("SET LOCAL ROLE app_user");
        outcomes.push({ ordinal: entry?.ordinal ?? null, result });
      }
      async function processContact(id: string, entry?: Entry) {
        const [person] = await pageContacts(tx, workspace, key, [id]);
        if (!person) conflict("No active contact for this request.");
        const {
          rows: [latest],
        } = await tx.query<{ kind: string }>(
          "SELECT kind FROM crm.disposition WHERE workspace_id=$1 AND contact_id=$2 AND kind IN ('hold','release') ORDER BY sequence DESC LIMIT 1",
          [workspace, id],
        );
        const held = latest?.kind === "hold";
        if (cmd.action !== "rollback") {
          if (cmd.version !== person.version)
            conflict("Refresh the contact version.");
          if (cmd.action === "hold" || cmd.action === "release") {
            if (held === (cmd.action === "hold"))
              conflict("Retention state already set.");
            return record(id, cmd.action);
          }
          if (held) conflict("Retention hold must be released first.");
        }
        const { rows: items } = await tx.query<Row>(
          "SELECT * FROM crm.record_item WHERE workspace_id=$1 AND contact_id=$2",
          [workspace, id],
        );
        const { rows: events } = await tx.query<PreferenceRow>(
          "SELECT * FROM crm.preference_event WHERE workspace_id=$1 AND contact_id=$2",
          [workspace, id],
        );
        const { rows: extra } = await tx.query<{ id: string }>(
          "SELECT id FROM crm.opportunity WHERE workspace_id=$1 AND contact_id=$2 AND NOT is_primary",
          [workspace, id],
        );
        const markers = new Set<string>();
        function remember(kind: "email" | "phone", text: string) {
          const hash = marker(root, workspace, kind, text);
          if (hash) markers.add(hash);
        }
        if (entry) {
          if (
            held ||
            entry.decision !== "created" ||
            entry.contact_version !== person.version ||
            extra.length ||
            (
              await tx.query(
                "SELECT FROM crm.form_receipt WHERE workspace_id=$1 AND contact_id=$2 LIMIT 1",
                [workspace, id],
              )
            ).rows.length ||
            items.length ||
            events.length
          )
            return record(id, "review", entry);
        } else {
          remember("email", person.email);
          remember("phone", person.phone);
          for (const row of items) {
            const item = openItem(key, row);
            if (item.kind === "email" || item.kind === "phone")
              remember(item.kind, item.value);
          }
          let requested = false;
          for (const row of events) {
            const { target } = openPreference(key, row);
            if (row.kind === "erasure") requested = true;
            if (target)
              remember(
                target.channel === "sms" ? "phone" : "email",
                target.value,
              );
          }
          if (!requested) conflict("Recorded erasure request required.");
        }
        for (const deal of extra)
          await tx.query(
            "UPDATE crm.opportunity SET title_enc=$3,value_cents=0,owner_id=NULL,expected_close=NULL,probability=0,loss_reason=NULL WHERE workspace_id=$1 AND id=$2",
            [
              workspace,
              deal.id,
              key.seal(deal.id, "opportunity.title", "Retired"),
            ],
          );
        await crmRepository(tx, workspace, key).save({
          id,
          version: person.version,
          name: "Retired",
          email: "",
          phone: "",
          company: "",
          owner: "Unassigned",
          source: "Retired",
          notes: "",
          title: "Retired",
          value: 0,
        });
        await record(id, entry ? "compensated" : "erased", entry, [...markers]);
      }
      if (cmd.action === "rollback") {
        const { rows } = await tx.query<Entry & { prior: Result | null }>(
          `SELECT e.*,coalesce(d.kind, CASE WHEN EXISTS (
        SELECT FROM crm.disposition r WHERE r.workspace_id=e.workspace_id AND r.contact_id=e.contact_id AND r.kind='erased'
      ) THEN 'skipped' END) AS prior FROM crm.import_entry e
      LEFT JOIN crm.disposition d ON d.workspace_id=e.workspace_id AND d.entry_id=e.id
      WHERE e.workspace_id=$1 AND e.batch_index=(SELECT batch_index FROM crm.import_entry WHERE workspace_id=$1 AND id=$2)
      ORDER BY e.ordinal`,
          [workspace, cmd.entryId],
        );
        if (!rows.length) conflict("Batch unavailable.");
        for (const entry of rows) {
          openReceipt(key, entry);
          if (entry.prior || !entry.contact_id)
            outcomes.push({
              ordinal: entry.ordinal,
              result: entry.prior ?? "skipped",
            });
          else await processContact(entry.contact_id, entry);
        }
      } else await processContact(cmd.contactId);
      return outcomes;
    },
    "admin",
    "contacts." + cmd.action,
  );
}
