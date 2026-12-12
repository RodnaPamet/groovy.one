import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adapter} from '../src/video.mjs';

const brief='A ceramic cup on a desk.';
const credentials={key:'fixture',secret:'test-only'};
const connection={tenant:'alpha',connection:'c1',revision:'r1',project:'project-1',enabled:true,mode:'PROPOSE_ONLY'};
const make=(provider,send,changes={})=>adapter({...connection,provider,...changes},credentials,send);
const approve=q=>({...q,reserved:true,approved:true,intent:'8e77808c-6327-43ce-ad30-f531df59b680',expiresAt:Date.now()+60000});
const ok=(obj,status=200)=>Response.json(obj,{status});
const hf='higgsfield', sc='scenario', url='https://media.example.test/a.mp4';
const jobId='17d1cec6-412a-4a1f-bba6-75b10b68a14d';
const asset={id:'a1',kind:'video',mimeType:'video/mp4',status:'success',url};

test('Higgsfield request identity, one-hour retention and completed status',async()=>{
  const requests=[];
  const h=make(hf,async (u,r)=>{
    requests.push([u,r]);
    if(u.includes('/estimate/'))return ok({usd:'0.60'});
    return ok({request_id:jobId,status:r.method==='POST'?'queued':'completed',video:{url}});
  });
  const q=await h.estimate(brief);
  assert.equal(q.unit,'USD');
  const permit=approve(q);
  assert.deepEqual(await h.submit(brief,permit),{state:'accepted',job:jobId});
  assert.deepEqual(await h.poll(jobId),{state:'ingesting',source:url});
  const [[estimate,e],[submit,s],[poll,g]]=requests;
  assert.equal(submit,'https://api.higgsfield.ai/kling-video/v3.0/std/text-to-video');
  assert.equal(estimate,submit.replace('/kling','/estimate/kling'));
  assert.equal(e.body,s.body);
  assert.equal(s.headers.Authorization,'Key fixture:test-only');
  assert.equal(s.headers['Idempotency-Key'],permit.intent);
  assert.equal(s.headers['Hf-Expires-After'],'3600');
  assert.equal(poll,'https://api.higgsfield.ai/requests/'+jobId+'/status');
  assert.equal(g.method,'GET');
  assert.equal(g.redirect,'error');
  assert.equal(JSON.parse(s.body).sound,'off');
});

test('Scenario 269 is quote only, binds a project and resolves one video asset',async()=>{
  const requests=[];
  const c=make(sc,async(u,r)=>{
    requests.push([u,r]);
    if(u.includes('dryRun='))return ok({creativeUnitsCost:12},269);
    if(u.includes('/assets/'))return ok({asset});
    return ok({job:{jobId,status:'success',metadata:{assetIds:['a1']}}});
  });
  const q=await c.estimate(brief);
  assert.equal(q.unit,'CU');
  const permit=approve(q);
  assert.equal((await c.submit(brief,permit)).job,jobId);
  assert.deepEqual(await c.poll(jobId),{state:'ingesting',source:url});
  const [[estimate,e],[submit,s],[poll],[getAsset]]=requests;
  assert.equal(submit,'https://api.cloud.scenario.com/v1/generate/custom/model_veo3-1-fast?projectId=project-1');
  assert.equal(estimate,submit+'&dryRun=api');
  assert.equal(e.body,s.body);
  assert.equal(JSON.parse(s.body).generateAudio,false);
  assert.equal(s.headers.Authorization,'Basic '+Buffer.from('fixture:test-only').toString('base64'));
  assert.equal(s.headers['X-Scenario-Task-Id'],permit.intent);
  assert.equal(poll,'https://api.cloud.scenario.com/v1/jobs/'+jobId+'?projectId=project-1');
  assert.equal(getAsset,'https://api.cloud.scenario.com/v1/assets/a1?projectId=project-1');
});

test('connection state, quote binding and changed terms fail before submit',async()=>{
  let calls=0;
  const send=async()=>{calls++;return ok({creativeUnitsCost:10},269)};
  const c=make(sc,send), permit=approve(await c.estimate(brief));
  for(const changes of [{enabled:false},{project:'x/y'},{provider:'unknown'}])assert.throws(()=>make(sc,send,changes));
  assert.throws(()=>adapter({...connection,provider:hf},{key:'',secret:'s'},send));
  for(const changes of [{tenant:'beta'},{mode:'DISABLED'},{project:'z'},{revision:'r2'},{connection:'c2'}])
    await assert.rejects(make(sc,send,changes).submit(brief,permit));
  for(const changes of [{approved:false},{reserved:false},{amount:'5'},{unit:'USD'},{expiresAt:0}])
    await assert.rejects(c.submit(brief,{...permit,...changes}));
  await assert.rejects(c.submit(brief+'!',permit));
  await assert.rejects(c.estimate(' '));
  await assert.rejects(c.poll('../bad'));
  assert.equal(calls,1);
});

for (const provider of [hf,sc]) {
  test(provider+' leaves unknown acceptance for reconciliation without retry',async()=>{
    let calls=0;
    const c=make(provider,async()=>{
      if(++calls===1)return provider===hf?ok({usd:'0.4'}):ok({creativeUnitsCost:1},269);
      throw Error('sensitive transport exception');
    });
    const permit=approve(await c.estimate(brief));
    assert.deepEqual(await c.submit(brief,permit),{state:'unknown',recovery:provider===hf?'reconcile-same-key':'reconcile-only'});
    assert.equal(calls,2);
  });
  test(provider+' non-success states and unrecognized receipts',async()=>{
    const poll=status=>make(provider,async()=>ok(provider===hf?{request_id:jobId,status}:{job:{jobId,status}})).poll(jobId);
    for(const [status,state] of [['queued','running'],['canceled','canceled'],[provider===hf?'failed':'failure','failed'],['nsfw','blocked']])
      assert.equal((await poll(status)).state,state);
    await assert.rejects(poll('other'));
    await assert.rejects(poll(provider===hf?'completed':'success'));
    await assert.rejects(make(provider,async()=>ok({})).poll(jobId),/mismatch/);
  });
}
test('incomplete and flagged outputs stay private, provider errors are sanitized',async()=>{
  for (const [status,msg] of [[401,'reauthorize'],[403,'reauthorize'],[429,'throttled'],[500,'unexpected response']])
    await assert.rejects(make(hf,async()=>ok({},status)).estimate(brief),{message:msg});
  await assert.rejects(make(hf,async()=>new Response('not json')).estimate(brief),/invalid response/);
  await assert.rejects(make(hf,async()=>ok({usd:'unknown'})).estimate(brief),/invalid quote/);
  await assert.rejects(make(sc,async()=>ok({creativeUnitsCost:-1},269)).estimate(brief),/invalid quote/);
  await assert.rejects(make(sc,async()=>ok({creativeUnitsCost:3})).estimate(brief),/unexpected response/);
  const poll=patch=>make(sc,async u=>ok(u.includes('/assets/')?{asset:{...asset,...patch}}:{job:{jobId,status:'success',metadata:{assetIds:['a1']}}})).poll(jobId);
  for(const update of [{id:'wrong'},{kind:'image'},{url:'http://example.test/'}])await assert.rejects(poll(update));
  assert.equal((await poll({nsfw:['review']})).state,'blocked');
});
