import {createCipheriv, createDecipheriv, randomBytes} from 'node:crypto';

// Resolve membership/assignment or an authorized job principal BEFORE entering.
export async function inWorkspace(db, tenant, use) {
  if (typeof tenant !== 'string' || !tenant.trim()) throw Error('missing workspace');
  return db.transaction(async tx => {
    await tx.exec('SET LOCAL ROLE app_user');
    await tx.query("SELECT set_config('app.tenant_id', $1, true)", [tenant]);
    return use(tx);
  });
}

// Keys are supplied by the host. AAD binds ciphertext to its exact business slot.
function aad({tenant, table, row, field, version}) {
  const values = [tenant, table, row, field, version];
  if (!values.every(x => typeof x === 'string' && x.length)) throw Error('missing binding');
  return Buffer.from(JSON.stringify(['agency-crm-v1', ...values]));
}

export function seal(key, slot, value) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aad(slot));
  const ct = Buffer.concat([c.update(value, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}

export function open(key, slot, bytes) {
  return openBytes(key, slot, bytes).toString('utf8');
}

export function openBytes(key, slot, bytes) {
  const data = Buffer.from(bytes);
  if (data.length < 28) throw Error('invalid envelope');
  const c = createDecipheriv('aes-256-gcm', key, data.subarray(0,12));
  c.setAAD(aad(slot));
  c.setAuthTag(data.subarray(12,28));
  return Buffer.concat([c.update(data.subarray(28)), c.final()]);
}

// Call only after the host has verified the operator, connection revision,
// quote and remaining budget and persisted one approved reservation.
// Commit BEFORE external I/O. A stranded submitting job needs reconciliation.
export async function takeReservation(db,tenant,renderId) {
  return inWorkspace(db,tenant,async tx => {
    const {rows} = await tx.query(`
      UPDATE crm.render AS r SET status='submitting'
      FROM crm.connection AS c
      WHERE r.tenant_id=$1 AND r.id=$2 AND r.status='reserved'
        AND c.tenant_id=r.tenant_id AND c.id=r.connection_id AND c.enabled
      RETURNING r.intent_key,r.connection_id`,[tenant,renderId]);
    return rows[0] ?? null;
  });
}
