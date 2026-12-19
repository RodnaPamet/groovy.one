import { phoneIndex, verifyPhoneIndex } from "./record-values";
import { randomUUID } from "node:crypto";
import type { Transaction } from "./types";
import { stages } from "./fixtures";
import { verifyEmailIndex, type WorkspaceCrypto } from "./protection";
import { CrmError } from "./validation";
import type { Contact, ContactInput, ContactUpdate, CrmData, Stage } from "./types";

type ContactRow = {
  id: string;
  version: number;
  created_at: Date;
  name_enc: Uint8Array;
  email_enc: Uint8Array;
  email_index: Uint8Array | null;
  phone_enc: Uint8Array;
  phone_index: Uint8Array | null;
  company_enc: Uint8Array;
  owner_enc: Uint8Array;
  notes_enc: Uint8Array;
  source_enc: Uint8Array;
  opportunity_id: string;
  title_enc: Uint8Array;
  stage_id: string;
  value_cents: number | bigint;
};

function decode(row: ContactRow, crypto: WorkspaceCrypto): Contact {
  const email = crypto.open(row.id, "contact.email", row.email_enc);
  verifyEmailIndex(crypto,email,row.email_index);
  const phone = crypto.open(row.id, "contact.phone", row.phone_enc);
  if (crypto.scoped) verifyPhoneIndex(crypto,phone,row.phone_index);
  return {
    id: row.id,
    version: row.version,
    createdAt: row.created_at.toISOString(),
    name: crypto.open(row.id, "contact.name", row.name_enc),
    email,
    phone,
    company: crypto.open(row.id, "contact.company", row.company_enc),
    owner: crypto.open(row.id, "contact.owner", row.owner_enc),
    source: crypto.open(row.id, "contact.source", row.source_enc),
    notes: crypto.open(row.id, "contact.notes", row.notes_enc),
    opportunity: {
      id: row.opportunity_id,
      value: Number(row.value_cents) / 100,
      title: crypto.open(row.opportunity_id, "opportunity.title", row.title_enc),
      stageId: row.stage_id,
    },
  };
}

const selectContact = `
  SELECT c.*, o.id AS opportunity_id, o.title_enc, o.value_cents, o.stage_id
  FROM crm.contact c JOIN crm.opportunity o
  ON c.workspace_id = o.workspace_id AND c.id = o.contact_id AND o.is_primary
  WHERE c.workspace_id = $1`;

export async function pageContacts(tx: Transaction, workspaceId: string, crypto: WorkspaceCrypto, ids: string[]) {
  const { rows } = await tx.query<ContactRow>(
    selectContact + " AND c.id=ANY($2::uuid[]) ORDER BY c.created_at DESC,c.id DESC",
    [workspaceId, ids],
  );
  return rows.map((row) => decode(row, crypto));
}

export function crmRepository(tx: Transaction, workspaceId: string, crypto: WorkspaceCrypto) {
  async function findByEmail(email: string) {
    const { rows } = await tx.query<ContactRow>(selectContact + " AND c.email_index = $2",
      [workspaceId, crypto.emailIndex(email)]);
    return rows.length ? decode(rows[0], crypto) : null;
  }

  async function snapshot(workspaces: CrmData["workspaces"]): Promise<CrmData> {
    const { rows: stages } = await tx.query<Stage>(
      "SELECT id, name FROM crm.stage WHERE workspace_id = $1 AND pipeline_id='sales' ORDER BY position",
      [workspaceId],
    );
    const { rows } = await tx.query<ContactRow>(selectContact + " ORDER BY c.created_at DESC, c.id", [workspaceId]);
    return { workspaceId, workspaces, stages, contacts: rows.map((row) => decode(row, crypto)) };
  }

  async function save(input: ContactInput | ContactUpdate, createdAt = new Date(), actor?: string, lossReason?: string | null) {
    let previous: Contact | undefined;
    if ("id" in input) {
      // Lock the aggregate root before updating its deal or writing history.
      const { rows } = await tx.query<ContactRow>(selectContact + " AND c.id = $2 FOR UPDATE OF c",
        [workspaceId, input.id]);
      if (!rows[0]) throw new CrmError(404, "CONTACT_NOT_FOUND", "Contact not found.");
      if (rows[0].version !== input.version) {
        throw new CrmError(409, "VERSION_CONFLICT", "This contact has changed. Refresh and try again.");
      }
      previous = decode(rows[0], crypto);
    }

    const id = previous?.id ?? randomUUID();
    const deal = previous?.opportunity;
    const opportunityId = deal?.id ?? randomUUID();
    const stage = input.stageId ?? deal?.stageId ?? stages[0].id;
    if (stage !== deal?.stageId) {
      if (stage === "lost" && !lossReason)
        throw new CrmError(400, "LOSS_REQUIRED", "Choose a loss reason in Pipeline.");
      if (deal && process.env.GROOVY_PIPELINE_READ_ONLY === "1")
        throw new CrmError(503, "MOVES_PAUSED", "Stage changes are paused.");
    }
    const name = input.name ?? previous!.name;
    const company = input.company ?? previous?.company ?? "";
    const email = input.email ?? previous?.email ?? "";
    const title = (input.title ?? deal?.title) || company || name;
    const cents = Math.round((input.value ?? deal?.value ?? 0) * 100);
    const version = (previous?.version ?? 0) + 1;
    const fields = [
      workspaceId, id,
      crypto.seal(id, "contact.name", name),
      crypto.seal(id, "contact.email", email),
      crypto.seal(id, "contact.phone", input.phone ?? previous?.phone ?? ""),
      crypto.seal(id, "contact.company", company),
      crypto.seal(id, "contact.owner", (input.owner ?? previous?.owner) || "Unassigned"),
      crypto.seal(id, "contact.source", (input.source ?? previous?.source) || "Manual"),
      crypto.seal(id, "contact.notes", input.notes ?? previous?.notes ?? ""),
      crypto.emailIndex(email),
    ];
    const opportunity = [
      workspaceId, opportunityId, stage,
      crypto.seal(opportunityId, "opportunity.title", title), cents,
    ];
    if (previous) {
      await tx.query(`
        UPDATE crm.contact SET name_enc=$3, email_enc=$4, phone_enc=$5, company_enc=$6,
          owner_enc=$7, source_enc=$8, notes_enc=$9, email_index=$10, version=version+1
        WHERE workspace_id=$1 AND id=$2`, fields);
      await tx.query(`
        UPDATE crm.opportunity SET stage_id=$3, title_enc=$4, value_cents=$5,
          loss_reason=CASE WHEN $3='lost' THEN coalesce($6,loss_reason) ELSE NULL END
        WHERE workspace_id=$1 AND id=$2`, [...opportunity, lossReason ?? null]);
    } else {
      await tx.query(`
        INSERT INTO crm.contact (workspace_id, id, name_enc, email_enc, phone_enc, company_enc,
          owner_enc, source_enc, notes_enc, email_index, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [...fields, createdAt.toISOString()]);
      await tx.query(`
        INSERT INTO crm.opportunity (workspace_id, id, stage_id, title_enc, value_cents, contact_id)
        VALUES ($1,$2,$3,$4,$5,$6)`, [...opportunity, id]);
    }
    if (crypto.scoped) await tx.query(
      "UPDATE crm.contact SET phone_index=$3 WHERE workspace_id=$1 AND id=$2",
      [workspaceId,id,phoneIndex(crypto,input.phone ?? previous?.phone ?? "")],
    );
    if (deal?.stageId !== stage) {
      await tx.query(`
        INSERT INTO crm.stage_change
          (workspace_id, opportunity_id, version, from_stage, to_stage, changed_at)
        VALUES ($1,$2,$3,$4,$5,$6)`,
        [workspaceId, opportunityId, version, deal?.stageId ?? null, stage, createdAt.toISOString()]);
    }
    // Seed imports use no actor and do not produce live events.
    if (actor) {
      const events = [previous ? "contact.updated" : "contact.created"];
      if (deal?.stageId !== stage) events.push("opportunity.stage_entered");
      for (const kind of events) await tx.query(
        `INSERT INTO jobs.outbox(workspace_id,kind,contact_id,opportunity_id,revision,actor_id,request_id)
        VALUES ($1,$2,$3,$4,$5,$6,current_setting('app.request_id')::uuid)`,
        [workspaceId, kind, id, opportunityId, version, actor],
      );
    }
    return {id,version};
  }
  return { save, snapshot, findByEmail };
}
