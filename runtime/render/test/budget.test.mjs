import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {reserveAttempt, recordOutcome, getAttempt} from '../budget.mjs';
import {executeDraftOnRender} from '../render-adapter.mjs';
const job={id:'request-1',project:'Chief',operation:'ai-draft',payload:{approvedPublicInput:true,brief:'public example'}};
const now=Date.UTC(2026,10,30,12)/1000;
const env={RENDER_AI_ENABLED:'true',RENDER_AI_DAILY_CALL_LIMIT:'2',RENDER_RUNTIME_URL:'https://example.com',RUNTIME_SECRET:'test-only-secret-32-bytes-or-longer'};
function db(){const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../migrations/0003_render_ai_attempts.sql',import.meta.url),'utf8'));return {prepare(q){return {bind(...args){return {first:async()=>sql.prepare(q).get(...args)??null}}}}};}
test('missing or invalid limit fails closed',async()=>{const d=db();for(const limit of [undefined,'0','-1','1.5','1001','01'])await assert.rejects(reserveAttempt(d,job,limit,now));assert.equal(await getAttempt(d,job.id),null)});
test('concurrent reservations obey global daily limit',async()=>{const d=db();const results=await Promise.allSettled(Array.from({length:8},(_,i)=>reserveAttempt(d,{...job,id:`r${i}`},'2',now)));assert.equal(results.filter(x=>x.status==='fulfilled').length,2)});
test('duplicate ID never reserves again even on later day',async()=>{const d=db();await reserveAttempt(d,job,'2',now);await assert.rejects(reserveAttempt(d,job,'2',now+86400),/duplicate|limit/i);await assert.rejects(reserveAttempt(d,{...job,payload:{...job.payload,brief:'changed'}},'2',now),/duplicate|limit/i)});
test('new UTC day allows fresh ID and stores no brief',async()=>{const d=db();await reserveAttempt(d,job,'1',now);const r=await reserveAttempt(d,{...job,id:'next'},'1',now+86400);assert.equal(r.status,'reserved');assert.equal(JSON.stringify(r).includes('public example'),false)});
test('ambiguous outcome remains charged against allowance and cannot transition again',async()=>{const d=db();await reserveAttempt(d,job,'1',now);assert.equal((await recordOutcome(d,job.id,'unconfirmed',null,now)).status,'unconfirmed');assert.equal(await recordOutcome(d,job.id,'completed',{input_tokens:2,output_tokens:1},now),null);await assert.rejects(reserveAttempt(d,{...job,id:'next'},'1',now),/limit/i)});
test('missing durable ledger refuses before network',async()=>{let calls=0;await assert.rejects(executeDraftOnRender(job,env,{fetcher:async()=>{calls++;throw Error('network')}}),/ledger/i);assert.equal(calls,0)});
test('transport failure consumes reservation and repeated ID never calls network again',async()=>{const d=db();let calls=0;const opts={now:()=>now,fetcher:async()=>{calls++;throw Error('network')}};const e={...env,RENDER_JOBS:d};await assert.rejects(executeDraftOnRender(job,e,opts));await assert.rejects(executeDraftOnRender(job,e,opts));assert.equal(calls,1);assert.equal((await getAttempt(d,job.id)).status,'unconfirmed')});
