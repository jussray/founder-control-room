import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRuntime} from '../server.mjs';
import {createGuard,createGuardWorker} from '../runtime-guard.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const secret='test-only-secret-at-least-32-characters';
const job={id:'one',project:'Chief',operation:'ai-draft',payload:{brief:'public text',approvedPublicInput:true}};
const result={text:'proposal',authority:'proposal-only',providerResponseId:'resp_test',model:'test',usage:{input_tokens:1,output_tokens:1}};
function db(){const s=new DatabaseSync(':memory:');s.exec(readFileSync(new URL('../migrations/0003_render_ai_attempts.sql',import.meta.url),'utf8'));return {prepare(q){return {bind(...a){return {first:async()=>s.prepare(q).get(...a)??null}}}}};}
async function withServer(opts,fn){const s=createRuntime({secret,...opts});await new Promise(r=>s.listen(0,'127.0.0.1',r));try{await fn(j=>fetch(`http://127.0.0.1:${s.address().port}/execute`,{method:'POST',headers:{authorization:`Bearer ${secret}`},body:JSON.stringify(j)}));}finally{await new Promise(r=>s.close(r));}}
function guard(d,limit='1'){const worker=createGuardWorker({secret,db:d,limit});return createGuard({url:'https://guard.example',secret,fetcher:(url,opts)=>worker(new Request(url,opts))});}
test('direct AI request fails closed without durable guard',async()=>{let calls=0;await withServer({draftProvider:async()=>{calls++;return result}},async post=>assert.equal((await post(job)).status,503));assert.equal(calls,0)});
test('direct requests share durable limit across runtime instances',async()=>{let calls=0;const d=db();const p=async()=>{calls++;return result};await withServer({draftProvider:p,draftGuard:guard(d)},async post=>assert.equal((await post(job)).status,200));await withServer({draftProvider:p,draftGuard:guard(d)},async post=>{assert.equal((await post(job)).status,429);assert.equal((await post({...job,id:'two'})).status,429)});assert.equal(calls,1)});
test('guard unavailable never calls provider',async()=>{let calls=0;await withServer({draftProvider:async()=>{calls++;return result},draftGuard:createGuard({url:'https://guard.example',secret,fetcher:async()=>{throw Error('offline')}})},async post=>assert.equal((await post(job)).status,503));assert.equal(calls,0)});
test('guard worker refuses unauthorized and arbitrary operations',async()=>{const w=createGuardWorker({secret,db:db(),limit:'1'});for(const [path,auth,status] of [['/reserve','wrong',401],['/sql',secret,404]])assert.equal((await w(new Request('https://guard.example'+path,{method:'POST',headers:{authorization:`Bearer ${auth}`},body:'{}'}))).status,status)});
test('provider failure consumes runtime reservation',async()=>{let calls=0;await withServer({draftGuard:guard(db()),draftProvider:async()=>{calls++;throw Error('timeout')}},async post=>{assert.equal((await post(job)).status,502);assert.equal((await post(job)).status,429)});assert.equal(calls,1)});

test('guard readiness is authenticated and does not reserve an attempt',async()=>{
 const d=db(),w=createGuardWorker({secret,db:d,limit:'1'});
 const url='https://guard.example/ready';
 assert.equal((await w(new Request(url))).status,401);
 const r=await w(new Request(url,{headers:{authorization:`Bearer ${secret}`}}));
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{ready:true,scope:'guard-ledger-read-only'});
 assert.equal(await d.prepare('SELECT count(*) AS n FROM render_ai_attempts').bind().first().then(x=>x.n),0);
 assert.equal(await guard(d).ready(),true);
});
test('guard readiness fails closed on missing schema, invalid allowance or absent database',async()=>{
 const s=new DatabaseSync(':memory:');const empty={prepare(q){return {bind(...a){return {first:async()=>s.prepare(q).get(...a)??null}}}}};
 try{for(const opts of [{db:empty,limit:'1'},{db:db(),limit:'0'},{db:undefined,limit:'1'}]){
 const w=createGuardWorker({secret,...opts});const r=await w(new Request('https://guard.example/ready',{headers:{authorization:`Bearer ${secret}`}}));assert.equal(r.status,503);
 }}finally{s.close();}
});
test('guard client rejects invalid readiness responses without reserving',async()=>{
 const g=createGuard({url:'https://guard.example',secret,fetcher:async(url,opts)=>{assert.equal(url.pathname,'/ready');assert.equal(opts.method,'GET');assert.equal(opts.body,undefined);return Response.json({ready:true,scope:'wrong'});}});
 await assert.rejects(()=>g.ready());
});
