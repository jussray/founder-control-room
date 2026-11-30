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
