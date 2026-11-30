import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createRuntime} from '../server.mjs';
import {executeJobOnRender} from '../render-adapter.mjs';
import {enqueue,runNext} from '../queue.mjs';
const secret='test-only-secret-32-bytes-or-longer';
const payload={checks:[{name:'build',status:'success'},{name:'test',status:'failure'},{name:'scan',status:'skipped'}]};
const job={id:'ci-1',project:'Muse',operation:'ci-summary',payload};
const expected={total:3,success:1,failure:1,pending:0,skipped:1,gate:'blocked'};
async function withRuntime(fn){const s=createRuntime({secret});await new Promise(r=>s.listen(0,'127.0.0.1',r));try{await fn({RENDER_ENABLED:'true',RENDER_RUNTIME_URL:`http://127.0.0.1:${s.address().port}`,RUNTIME_SECRET:secret});}finally{await new Promise(r=>s.close(r));}}
function db(){const sql=new DatabaseSync(':memory:');for(const f of ['0001_render_jobs.sql','0002_render_job_results.sql'])sql.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));return {prepare(q){return {bind(...args){return {first:async()=>sql.prepare(q).get(...args)??null}}}}};}
test('Muse CI summary reports failure and skipped checks as blocked',()=>withRuntime(async env=>{const r=await executeJobOnRender(job,env,{allowLoopback:true});assert.deepEqual(r.result,expected);}));
test('all successful reported checks yield reported-pass, not verified CI',()=>withRuntime(async env=>{const r=await executeJobOnRender({...job,payload:{checks:[{name:'build',status:'success'}]}},env,{allowLoopback:true});assert.equal(r.result.gate,'reported-pass');}));
test('empty, duplicate and unknown checks are rejected',()=>withRuntime(async env=>{for(const checks of [[],[payload.checks[0],payload.checks[0]],[{name:'build',status:'unknown'}]]) await assert.rejects(executeJobOnRender({...job,payload:{checks}},env,{allowLoopback:true}));}));
test('CI operation is restricted to FCR and Muse',()=>withRuntime(async env=>{await assert.rejects(executeJobOnRender({...job,project:'Chief'},env,{allowLoopback:true}));}));
test('queue persists real CI result and digest after HTTP execution',()=>withRuntime(async env=>{const d=db();await enqueue(d,job,100);const r=await runNext(d,env,{now:()=>100,adapterOptions:{allowLoopback:true}});assert.equal(r.status,'succeeded');assert.deepEqual(JSON.parse(r.result_json),expected);assert.match(r.fingerprint,/^[a-f0-9]{64}$/);}));
test('adapter rejects inconsistent provider result even with plausible digest',async()=>{await assert.rejects(executeJobOnRender(job,{RENDER_RUNTIME_URL:'https://example.com',RUNTIME_SECRET:secret},{fetcher:async()=>Response.json({runtime:'render',result:{...expected,gate:'reported-pass'},fingerprint:'a'.repeat(64)})}),/mismatch|Invalid/);});
test('execution endpoint independently enforces authorization and rejects invalid jobs',()=>withRuntime(async env=>{const url=new URL('/execute',env.RENDER_RUNTIME_URL);const body=JSON.stringify({operation:'ci-summary',project:'Chief',payload});assert.equal((await fetch(url,{method:'POST',body})).status,401);assert.equal((await fetch(url,{method:'POST',body,headers:{authorization:`Bearer ${secret}`}})).status,400);}));
test('result migration preserves existing queued jobs',()=>{const sql=new DatabaseSync(':memory:');try{sql.exec(readFileSync(new URL('../migrations/0001_render_jobs.sql',import.meta.url),'utf8'));sql.prepare("INSERT INTO render_jobs(id,project,operation,payload,status,available_at,created_at,updated_at) VALUES(?,?,?,?,'queued',100,100,100)").run('old','FCR','fingerprint','{}');sql.exec(readFileSync(new URL('../migrations/0002_render_job_results.sql',import.meta.url),'utf8'));assert.deepEqual({...sql.prepare('SELECT id,status,result_json FROM render_jobs').get()},{id:'old',status:'queued',result_json:null});}finally{sql.close();}});
