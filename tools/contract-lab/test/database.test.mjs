import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {inWorkspace, seal, open, takeReservation} from '../src/boundary.mjs';

const key = randomBytes(32);
const cid = randomUUID();
const binding = {tenant:'alpha',table:'connection',row:cid,field:'secret',version:'v2'};
const secret = seal(key,binding,'fake-api-secret');

test('AES-GCM rejects wrong tenant, field, key version, damaged tag and invalid envelopes', () => {
  assert.notDeepEqual(secret,seal(key,binding,'fake-api-secret'));
  assert.equal(secret.includes('fake-api-secret'),false);
  assert.throws(()=>open(randomBytes(32),binding,secret));
  for (const k of Object.keys(binding)) assert.throws(()=>open(key,{...binding,[k]:'other'},secret));
  const bad = Buffer.from(secret); bad[12]^=1;
  assert.throws(()=>open(key,binding,bad));
  assert.throws(()=>open(key,binding,new Uint8Array(2)));
  assert.throws(()=>seal(key,{},'x'));
  assert.throws(()=>seal(undefined,binding,'x'));
});

test('three forced RLS tables use local scope under restricted role', async t=>{
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(await readFile('schema.sql','utf8'));
  const tables = await db.query("SELECT relname FROM pg_class WHERE relnamespace='crm'::regnamespace AND relkind='r' AND relrowsecurity AND relforcerowsecurity");
  assert.deepEqual(tables.rows.map(x=>x.relname).sort(),['asset','connection','render']);
  const as = (tenant,sql,args=[])=>inWorkspace(db,tenant,tx=>tx.query(sql,args));
  const rid = randomUUID(), intent=randomUUID();
  await assert.rejects(inWorkspace(db,'',()=>{}));
  await as('alpha',"insert into crm.connection values ('alpha',$1,'scenario',$2,false)",[cid,secret]);
  const result = await as('alpha','select secret_encrypted,current_user from crm.connection');
  assert.equal(result.rows[0].current_user,'app_user');
  assert.equal(open(key,binding,result.rows[0].secret_encrypted),'fake-api-secret');
  assert.deepEqual((await as('beta','select * from crm.connection')).rows,[]);
  assert.equal((await as('beta','delete from crm.connection')).affectedRows,0);
  await assert.rejects(as('alpha',"update crm.connection set tenant_id='beta'"),{code:'42501'});
  await assert.rejects(as('beta',"insert into crm.connection values ('alpha',$1,'scenario',$2,false)",[randomUUID(),secret]),{code:'42501'});
  const write = tenant=>as(tenant,'insert into crm.render (tenant_id,id,connection_id,intent_key,brief_encrypted) values ($1,$2,$3,$4,$5)',
    [tenant,rid,cid,intent,seal(key,{...binding,row:rid,table:'render',field:'brief'},'synthetic')]);
  await assert.rejects(write('beta'),{code:'23503'});
  await write('alpha');
  await assert.rejects(write('alpha'),{code:'23505'});
  await as('alpha',"update crm.render set status='reserved'");
  assert.equal(await takeReservation(db,'alpha',rid),null);
  await as('alpha','update crm.connection set enabled=true');
  assert.equal(await takeReservation(db,'beta',rid),null);
  const claims=await Promise.all([takeReservation(db,'alpha',rid),takeReservation(db,'alpha',rid)]);
  assert.deepEqual(claims.filter(Boolean),[{intent_key:intent,connection_id:cid}]);
  assert.equal(await takeReservation(db,'alpha',rid),null);
  await as('alpha',"insert into crm.asset values ('alpha',$1,$2,$3,$4)",[randomUUID(),rid,randomBytes(32),secret]);
  for (const table of ['connection','render','asset']) {
    assert.equal((await as('alpha','select * from crm.'+table)).rows.length,1);
    assert.equal((await as('beta','select * from crm.'+table)).rows.length,0);
    await db.transaction(async tx=>{
      await tx.exec('SET LOCAL ROLE app_user');
      assert.deepEqual((await tx.query('select * from crm.'+table)).rows,[]);
    });
  }
});
