import {reserveAttempt,recordOutcome} from './budget.mjs';
import {validateDraft,validateDraftResult} from './provider.mjs';
import {summarizeCI} from './operations.mjs';
async function requestRuntime(payload, env, path, {allowLoopback = false, fetcher = fetch, timeoutMs = 30000} = {}) {
  const base = new URL(env.RENDER_RUNTIME_URL);
  const local = allowLoopback && ['127.0.0.1','localhost','[::1]'].includes(base.hostname) && base.protocol === 'http:';
  if ((base.protocol !== 'https:' && !local) || base.username || base.password) throw new Error('Runtime requires HTTPS without URL credentials');
  if (typeof env.RUNTIME_SECRET !== 'string' || new TextEncoder().encode(env.RUNTIME_SECRET).length < 32) throw new Error('Missing or invalid runtime secret');
  const body = JSON.stringify(payload);
  if (typeof body !== 'string') throw new Error('Payload must be JSON serializable');
  const bytes = new TextEncoder().encode(body);
  if (bytes.length > 1024 * 1024) throw new Error('Payload too large');
  const response = await fetcher(new URL(path,base), {method:'POST',headers:{authorization:`Bearer ${env.RUNTIME_SECRET}`,'content-type':'application/json'},body,redirect:'manual',signal:AbortSignal.timeout(timeoutMs)});
  if (!response.ok) throw new Error(`Render execution: ${response.status}`);
  return {result:await response.json(),bytes};
}
export async function executeOnRender(payload,env,options){
  const {result,bytes}=await requestRuntime(payload,env,'/fingerprint',options);
  if (result?.runtime !== 'render' || typeof result.fingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(result.fingerprint)) throw new Error('Invalid runtime response');
  const expected = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  if (result.fingerprint !== expected) throw new Error('Runtime fingerprint mismatch');
  return {runtime:result.runtime,fingerprint:result.fingerprint};
}

export async function executeJobOnRender(job,env,options){
 if(job.operation!=='ci-summary')throw Error('Unsupported operation');
 const expected=summarizeCI(job.project,job.payload);
 const {result}=await requestRuntime({project:job.project,operation:job.operation,payload:job.payload},env,'/execute',options);
 if(result?.runtime!=='render'||JSON.stringify(result.result)!==JSON.stringify(expected))throw Error('Runtime result mismatch');
 const bytes=new TextEncoder().encode(JSON.stringify(expected));
 const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(result.fingerprint!==fingerprint)throw Error('Runtime result digest mismatch');
 return {runtime:'render',result:expected,fingerprint};
}

// Direct invocation only: never automatically retry a potentially billable call.
export async function executeDraftOnRender(job,env,options){
 if(env.RENDER_AI_ENABLED!=='true')throw Error('AI execution disabled');
 validateDraft(job);
 const now=options?.now??(()=>Math.floor(Date.now()/1000));
 const ledger=env.RENDER_JOBS;
 await reserveAttempt(ledger,job,env.RENDER_AI_DAILY_CALL_LIMIT,now());
 try {
 const {result}=await requestRuntime({id:job.id,project:job.project,operation:job.operation,payload:job.payload},env,'/execute',options);
 if(result?.runtime!=='render')throw Error('Invalid runtime response');
 const draft=validateDraftResult(result.result);
 const bytes=new TextEncoder().encode(JSON.stringify(draft));
 const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(result.fingerprint!==fingerprint)throw Error('Runtime result digest mismatch');
 const receipt=await recordOutcome(ledger,job.id,'completed',draft.usage,now());
 if(!receipt)throw Error('Attempt receipt unavailable');
 return {runtime:'render',result:draft,fingerprint};
 }catch(error){
  // A timeout or failure does not establish that the provider did not bill.
  await recordOutcome(ledger,job.id,'unconfirmed',null,now()).catch(()=>{});
  throw error;
 }
}

export async function executeMediaOnRender(job,env,options){
 if(env.RENDER_MEDIA_ENABLED!=='true')throw Error('Media execution disabled');
 const p=job?.payload;const video=job?.project==='MakeVideo';
 if(job?.operation!=='render-media'||(!video&&job?.project!=='MakeImage')||!p||p.format!==(video?'mp4':'png')||!['portrait','landscape'].includes(p.orientation))throw Error('Invalid media request');
 const {result:envelope}=await requestRuntime({project:job.project,operation:job.operation,payload:p},env,'/execute',options);
 const r=envelope?.result;const [w,h]=p.orientation==='portrait'?[180,320]:[320,180];
 if(envelope?.runtime!=='render'||!r||r.mime!==(video?'video/mp4':'image/png')||r.width!==w||r.height!==h||typeof r.base64!=='string'||r.base64.length>699052||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(r.base64))throw Error('Invalid media result');
 const bytes=Uint8Array.from(atob(r.base64),c=>c.charCodeAt(0));
 const hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
 if(bytes.length<16||bytes.length>512*1024||await hex(bytes)!==r.sha256)throw Error('Media digest mismatch');
 if(video?String.fromCharCode(...bytes.slice(4,8))!=='ftyp':![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))throw Error('Invalid media signature');
 const result={mime:r.mime,width:r.width,height:r.height,sha256:r.sha256,base64:r.base64};
 const fingerprint=await hex(new TextEncoder().encode(JSON.stringify(result)));
 if(envelope.fingerprint!==fingerprint)throw Error('Runtime result digest mismatch');
 return {runtime:'render',result,fingerprint};
}
