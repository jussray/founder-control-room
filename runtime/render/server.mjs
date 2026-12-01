import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import {summarizeCI} from './operations.mjs';
import {createDraftProvider,validateDraft,validateDraftResult} from './provider.mjs';
import {createGuard} from './runtime-guard.mjs';
import {renderMedia,validateMedia} from './media.mjs';
const digest = data => createHash('sha256').update(data).digest();
export function createRuntime({ secret, maxBytes = 1024 * 1024, draftProvider, draftGuard, mediaEnabled=false, sourceSha } = {}) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32) throw new Error('RUNTIME_SECRET must contain at least 32 bytes');
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error('Invalid maxBytes');
  const expected = digest(`Bearer ${secret}`);
  const revision = typeof sourceSha === "string" && /^[0-9a-f]{40}$/.test(sourceSha) ? sourceSha : null;
  const server = http.createServer({requestTimeout: 15000, headersTimeout: 10000}, (req,res) => {
    const reply = (status, data, close = false) => {
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff', ...(close ? {connection:'close'} : {})});
      res.end(JSON.stringify(data));
    };
    req.on('error',()=>reply(400,{error:'Request interrupted'},true));
    if (req.method === 'GET' && req.url === '/health') return reply(200,{status:'healthy',runtime:'render'});
    if (!timingSafeEqual(digest(req.headers.authorization || ''),expected)) return reply(401,{error:'Unauthorized'},true);
    if (req.url === '/staging' && req.method === 'GET') return reply(200,{runtime:'render',aiEnabled:Boolean(draftProvider),mediaEnabled:mediaEnabled===true,sourceSha:revision});
    if (req.url === '/guard-ready') {
      if (req.method !== 'GET') return reply(405,{error:'Method not allowed'},true);
      if (typeof draftGuard?.ready !== 'function') return reply(503,{error:'Guard readiness unavailable'});
      return Promise.resolve().then(()=>draftGuard.ready()).then(ready=>ready===true?reply(200,{runtime:'render',sourceSha:revision,ready:true,scope:'guard-ledger-read-only'}):reply(503,{error:'Guard readiness unavailable'})).catch(()=>reply(503,{error:'Guard readiness unavailable'}));
    }
    if (!['/fingerprint','/execute'].includes(req.url)) return reply(404,{error:'Unknown operation'},true);
    if (req.method !== 'POST') return reply(405,{error:'Method not allowed'},true);
    if (Number(req.headers['content-length']) > maxBytes) return reply(413,{error:'Payload too large'},true);
    const hash = createHash('sha256'); const chunks=[]; let size = 0, rejected = false;
    req.on('data',chunk=>{ if(rejected) return; size += chunk.length; if(size > maxBytes){rejected=true;reply(413,{error:'Payload too large'},true);return;} hash.update(chunk); if(req.url==='/execute') chunks.push(chunk); });
    req.on('end',async()=>{if(rejected)return; if(req.url==='/fingerprint')return reply(200,{fingerprint:hash.digest('hex'),runtime:'render'});try{const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));let result;if(input?.operation==='ai-draft'){validateDraft(input);if(!draftProvider||!draftGuard)return reply(503,{error:'AI provider or guard disabled'});if(typeof input.id!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(input.id))throw Error('Invalid request ID');try{if(!await draftGuard.reserve(input))return reply(429,{error:'Duplicate request or daily limit reached'});}catch{return reply(503,{error:'Runtime guard unavailable'});}try{result=validateDraftResult(await draftProvider(input));await draftGuard.outcome(input,'completed',result.usage);}catch{await draftGuard.outcome(input,'unconfirmed',null).catch(()=>{});return reply(502,{error:'Provider execution unsuccessful'});}}else if(input?.operation==='render-media'){validateMedia(input);if(!mediaEnabled)return reply(503,{error:'Media disabled'});try{result=await renderMedia(input);}catch{return reply(502,{error:'Media execution unsuccessful'});}}else{if(input?.operation!=='ci-summary')throw Error('Unsupported operation');result=summarizeCI(input.project,input.payload);}return reply(200,{runtime:'render',result,fingerprint:digest(JSON.stringify(result)).toString('hex')});}catch{return reply(400,{error:'Invalid execution request'});}});
  });
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const aiEnabled=process.env.RENDER_AI_ENABLED==='true';
  const guardConfigured=aiEnabled||Boolean(process.env.RENDER_GUARD_URL||process.env.RENDER_GUARD_SECRET);
  const server=createRuntime({secret:process.env.RUNTIME_SECRET,sourceSha:process.env.RENDER_GIT_COMMIT,mediaEnabled:process.env.RENDER_MEDIA_ENABLED==='true',draftGuard:guardConfigured?createGuard({url:process.env.RENDER_GUARD_URL,secret:process.env.RENDER_GUARD_SECRET}):undefined,draftProvider:aiEnabled?createDraftProvider({enabled:true,token:process.env.OPENAI_API_KEY,model:process.env.RENDER_AI_MODEL}):undefined});
  server.listen(Number(process.env.PORT || 10000),'0.0.0.0');
  for(const signal of ['SIGTERM','SIGINT']) process.once(signal,()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),10000).unref();});
}
