import {test} from 'node:test';
import assert from 'node:assert/strict';
import {processFailure} from './scheduled-failure-receipts.mjs';
const head='a'.repeat(40);
const run={id:1,run_attempt:1,event:'schedule',conclusion:'failure',head_branch:'main',head_sha:head,head_repository:{full_name:'jussray/founder-control-room'}};
function store(){const keys=new Set();return {async insertOnce(r){const k=JSON.stringify([r.repository,r.runId,r.runAttempt,r.headSha]);if(keys.has(k))return false;keys.add(k);return true;}}}
test('concurrent replay has one winner',async()=>{const s=store();const results=await Promise.all([processFailure(run,head,s),processFailure(run,head,s)]);assert.deepEqual(results.map(r=>r.storage).sort(),['duplicate','recorded']);});
test('new attempt is distinct',async()=>{const s=store();await processFailure(run,head,s);assert.equal((await processFailure({...run,run_attempt:2},head,s)).storage,'recorded');});
test('invalid identity fails closed',async()=>assert.rejects(processFailure({...run,id:0},head,store())));
test('storage outage fails closed',async()=>assert.rejects(processFailure(run,head,{async insertOnce(){throw Error('unavailable')}})));
test('ignored events never write',async()=>assert.equal((await processFailure({...run,event:'push'},head,null)).disposition,'ignored'));
