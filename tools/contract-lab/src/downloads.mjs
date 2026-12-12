import { createHash, randomBytes } from "node:crypto";
import { inWorkspace, open, openBytes, seal } from "./boundary.mjs";

function objectSlot(tenant, id) {
  return { tenant, table: "asset", row: id, field: "object", version: "v1" };
}

// Store opaque bytes under a separate tenant media key, including binary video.
export function sealObject(mediaKey, tenant, id, bytes) {
  return seal(mediaKey, objectSlot(tenant, id), bytes);
}

// Offline storage contract. The host resolves the actor and active workspace.
// URLs are opaque keys into this fixture, never provider addresses or paths.
export function privateDownloads({
  db,
  key,
  mediaKeyFor,
  objects,
  authorized,
  now,
}) {
  const links = new Map();

  async function asset(actor, tenant, id) {
    if ((await authorized(actor, tenant)) !== true) return null;
    return inWorkspace(db, tenant, async (tx) => {
      const { rows } = await tx.query(
        `SELECT a.locator_encrypted, a.sha256 FROM crm.asset a
           JOIN crm.render r ON (a.tenant_id,a.render_id)=(r.tenant_id,r.id)
          WHERE a.id=$1 AND r.status='approved'`,
        [id],
      );
      return rows[0] ?? null;
    });
  }

  return {
    async issue(actor, tenant, id) {
      const row = await asset(actor, tenant, id);
      if (!row) return null;
      const link =
        "https://download.invalid/" + randomBytes(32).toString("base64url");
      links.set(link, {
        actor,
        tenant,
        id,
        checksum: Buffer.from(row.sha256),
        expires: now() + 60_000,
      });
      return link;
    },
    async redeem(actor, tenant, link) {
      const ticket = links.get(link);
      if (!ticket || ticket.actor !== actor || ticket.tenant !== tenant)
        return null;
      // Consume before the first await so two requests cannot redeem one link.
      links.delete(link);
      if (ticket.expires <= now()) return null;
      const row = await asset(actor, tenant, ticket.id);
      if (
        !row ||
        !ticket.checksum.equals(row.sha256) ||
        (await authorized(actor, tenant)) !== true ||
        ticket.expires <= now()
      )
        return null;
      const slot = {
        tenant,
        table: "asset",
        row: ticket.id,
        field: "locator",
        version: "v1",
      };
      try {
        const locator = open(key, slot, row.locator_encrypted);
        const stored = objects.get(tenant)?.get(locator);
        if (!stored) return null;
        const bytes = openBytes(
          mediaKeyFor(tenant),
          objectSlot(tenant, ticket.id),
          stored,
        );
        if (!createHash("sha256").update(bytes).digest().equals(row.sha256))
          return null;
        return bytes;
      } catch {
        // Missing key, invalid locator or unauthenticated object.
        return null;
      }
    },
  };
}
