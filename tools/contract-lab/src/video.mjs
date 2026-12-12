// Server-side transport contracts only. No global fetch or credential defaults.
import {createHash} from 'node:crypto';

const providers = new Map([
  ['higgsfield', {
    root: 'https://api.higgsfield.ai',
    path: '/kling-video/v3.0/std/text-to-video',
    body: prompt => ({prompt, duration:5, aspect_ratio:'9:16', sound:'off'})
  }],
  ['scenario', {
    root: 'https://api.cloud.scenario.com/v1',
    path: '/generate/custom/model_veo3-1-fast',
    body: prompt => ({prompt, duration:4, aspectRatio:'16:9', resolution:'720p', generateAudio:false})
  }]
]);

function id(s) {
  if (typeof s !== 'string' || !/^[a-zA-Z0-9_-]{1,160}$/.test(s)) throw Error('invalid identifier');
  return s;
}

function spec(binding, brief) {
  const p = providers.get(binding.provider);
  if (!p || !binding.enabled) throw Error('connection unavailable');
  const hf = binding.provider === 'higgsfield';
  if (typeof brief !== 'string' || !brief.trim() || brief.length > 2000) throw Error('invalid brief');
  const project = hf ? null : id(binding.project);
  const body = p.body(brief);
  const digest = createHash('sha256').update(JSON.stringify([
    id(binding.tenant), id(binding.connection), id(binding.revision), binding.provider,
    project, p.path, body, hf ? 3600 : null
  ])).digest('hex');
  return {p,hf,body,project,digest};
}

// Inject only a server-controlled transport and a previously authorized connection.
export function adapter(binding, {key,secret}, transport) {
  binding = {...binding};
  const {p,hf,project} = spec(binding, 'validate');
  if (![key,secret].every(s => typeof s === 'string' && /^[!-~]+$/.test(s)) || key.includes(':'))
    throw Error('invalid credentials');
  const pair = key+':'+secret;
  const authorization = hf ? 'Key '+pair : 'Basic '+Buffer.from(pair).toString('base64');

  function fingerprint(digest,amount,unit) {
    return createHash('sha256').update(JSON.stringify([digest,amount,unit])).digest('hex');
  }
  async function call(path, body, extra={}, dry=false) {
    const url = new URL(p.root+path);
    if (project) url.searchParams.set('projectId',project);
    if (dry) url.searchParams.set('dryRun','api');
    const req = {method:body?'POST':'GET', redirect:'error', signal:AbortSignal.timeout(30000),
      headers:{Authorization:authorization, 'Content-Type':'application/json', ...extra},
      body:body ? JSON.stringify(body) : undefined};
    let res;
    try { res = await transport(url.href,req); } catch { throw Error('transport unavailable'); }
    if (res.status===401 || res.status===403) throw Error('reauthorize');
    if (res.status===429) throw Error('throttled');
    if (!res.ok || (dry && res.status!==269)) throw Error('unexpected response');
    try { return await res.json(); } catch { throw Error('invalid response'); }
  }

  return {
    async estimate(brief) {
      const {body,digest} = spec(binding,brief);
      const data = await call((hf?'/estimate':'')+p.path,body,{},!hf);
      const cost = hf ? data.usd : data.creativeUnitsCost;
      if (!(hf ? typeof cost==='string' && /^\d+(\.\d+)?$/.test(cost)
        : Number.isFinite(cost) && cost>=0)) throw Error('invalid quote');
      const unit = hf?'USD':'CU';
      const amount = String(cost);
      return {digest:fingerprint(digest,amount,unit),amount,unit};
    },
    // The host must persist a one-use, human-approved reservation before calling.
    async submit(brief, permit) {
      const {body,digest} = spec(binding,brief);
      if (binding.mode!=='PROPOSE_ONLY' || permit?.reserved!==true || permit.approved!==true ||
          permit.digest!==fingerprint(digest,permit.amount,permit.unit) ||
          !Number.isSafeInteger(permit.expiresAt) || permit.expiresAt<=Date.now()) throw Error('approval required');
      const intent = id(permit.intent);
      const headers = hf ? {'Idempotency-Key':intent,'Hf-Expires-After':'3600'}
        : {'X-Scenario-Task-Id':intent};
      try {
        const data = await call(p.path,body,headers);
        return {state:'accepted',job:id(hf ? data.request_id : data.job?.jobId)};
      } catch {
        // Never circulate raw transport exceptions, provider bodies or signed URLs.
        return {state:'unknown',recovery:hf?'reconcile-same-key':'reconcile-only'};
      }
    },
    async poll(job) {
      id(job);
      const data = await call(hf ? '/requests/'+job+'/status' : '/jobs/'+job);
      const r = hf ? data : data.job;
      if ((hf ? r?.request_id : r?.jobId)!==job) throw Error('job mismatch');
      if ((hf?['queued','in_progress']:['pending','queued','warming-up','in-progress','finalizing']).includes(r.status))
        return {state:'running'};
      if (r.status==='canceled') return {state:'canceled'};
      if (r.status==='nsfw') return {state:'blocked'};
      if (r.status===(hf?'failed':'failure')) return {state:'failed'};
      if (r.status!==(hf?'completed':'success')) throw Error('unknown state');
      if (hf) return {state:'ingesting',source:source(r.video?.url)};
      const ids = r.metadata?.assetIds;
      if (!Array.isArray(ids) || ids.length!==1) throw Error('review outputs');
      const asset = (await call('/assets/'+id(ids[0]))).asset;
      if (asset?.id!==ids[0]) throw Error('asset mismatch');
      if (asset.kind!=='video' || asset.status!=='success' || !asset.mimeType?.startsWith('video/'))
        throw Error('invalid asset');
      if (asset.nsfw?.length) return {state:'blocked'};
      return {state:'ingesting',source:source(asset.url)};
    }
  };
}

// A locator for a restricted ingest worker, never a public playback URL.
// The worker still needs its own origin/IP policy, byte limits and media checks.
function source(value) {
  let u;
  try { u = new URL(value); } catch { throw Error('invalid media source'); }
  if (u.protocol!=='https:' || u.username || u.password) throw Error('invalid media source');
  return u.href;
}
