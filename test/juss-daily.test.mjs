import test from 'node:test';
import assert from 'node:assert/strict';
import {readDailySources} from '../public/control-room/juss-daily.js';
const schemas={'/dashboard/operations':'fcr/operations@1','/dashboard/portfolio-progress':'fcr/portfolio-progress@2','/dashboard/juss-daily/history':'fcr/juss-daily-history@1'};
const response=(status,data)=>({status,ok:status===200,json:async()=>data});
test('reads authorized sources in place without cached responses',async()=>{const calls=[];const result=await readDailySources(async(path,init)=>{calls.push(path);assert.equal(init.credentials,'same-origin');assert.equal(init.cache,'no-store');return response(200,{schema:schemas[path]})});assert.equal(calls.length,3);assert.ok(result.authorized);assert.ok(Object.values(result.sources).every(x=>x.state==='observed'))});
test('one provider failure does not erase other source observations',async()=>{const r=await readDailySources(async path=>path.includes('progress')?response(503,{}):response(200,{schema:schemas[path]}));assert.equal(r.sources.progress.state,'unavailable');assert.equal(r.sources.operations.state,'observed')});
test('authorization denial clears every source',async()=>{const r=await readDailySources(async path=>path.includes('history')?response(403,{}):response(200,{schema:schemas[path]}));assert.equal(r.authorized,false);assert.ok(Object.values(r.sources).every(x=>x.data===null))});
test('wrong schema or network failure never becomes a successful observation',async()=>{for(const f of [async()=>response(200,{schema:'wrong'}),async()=>{throw Error('offline')}]){const r=await readDailySources(f);assert.ok(Object.values(r.sources).every(x=>x.state==='unavailable'))}});
