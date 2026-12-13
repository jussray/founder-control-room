import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createEditorialDecisionStore } from './decision-store.mjs';

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE founder_editorial_draft_decisions(id TEXT PRIMARY KEY, founder_user_id TEXT, action TEXT, provider TEXT, digest TEXT, state TEXT, expires_at INTEGER, consumed_at INTEGER);`);
  db.prepare('INSERT INTO founder_editorial_draft_decisions VALUES (?,?,?,?,?,?,?,NULL)').run('decision-1','owner','editorial-draft-create','resend','a'.repeat(64),'approved',2000);
  const client = {from(table) {
    assert.equal(table,'founder_editorial_draft_decisions');
    const filters = [], values = [];
    let patch;
    const q = {update(v){patch=v;return q;},eq(k,v){filters.push(k+'=?');values.push(v);return q;},gt(k,v){filters.push(k+'>?');values.push(v);return q;},select(){return q;},async maybeSingle(){
      const keys = Object.keys(patch);
      const row = db.prepare(`UPDATE ${table} SET ${keys.map(k=>k+'=?').join(',')} WHERE ${filters.join(' AND ')} RETURNING *`).get(...Object.values(patch),...values);
      return {data:row??null,error:null};
    }};
    return q;
  }};
  return {db,store:createEditorialDecisionStore(client)};
}
const input = {founderUserId:'owner',decisionId:'decision-1',action:'editorial-draft-create',now:1000};
test('database claim is owner-scoped and single-use',async t=>{
  const {store}=fixture(t);
  const results=await Promise.all([store.claimDecision(input),store.claimDecision(input)]);
  const claimed=results.filter(Boolean);
  assert.equal(claimed.length,1);
  assert.equal(claimed[0].digest,'a'.repeat(64));
  assert.equal(claimed[0].state,'consumed');
  assert.equal(claimed[0].consumedAt,1000);
});
test('wrong owner, action, expired and revoked cannot claim',async t=>{
  const {db,store}=fixture(t);
  for(const change of [{founderUserId:'other'},{action:'social-publish'},{now:2000}]) assert.equal(await store.claimDecision({...input,...change}),null);
  db.exec("UPDATE founder_editorial_draft_decisions SET state='revoked'");
  assert.equal(await store.claimDecision(input),null);
});
test('database error is not an approval',async()=>{
  const store=createEditorialDecisionStore({from(){throw Error('unavailable')}});
  await assert.rejects(store.claimDecision(input),/unavailable/);
});
