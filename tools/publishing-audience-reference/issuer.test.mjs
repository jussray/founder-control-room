import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { issueEditorialDraftGrant } from './issuer.mjs';

const now = 1000;
async function setup(t) {
  const keys = await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify']);
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE decision(id TEXT PRIMARY KEY, founderUserId TEXT, action TEXT, state TEXT, provider TEXT, digest TEXT, expiresAt INTEGER, consumedAt INTEGER);
  CREATE TABLE editorial_draft_approval(id TEXT PRIMARY KEY,digest TEXT,provider TEXT,expires_at INTEGER,state TEXT);`);
  db.prepare('INSERT INTO decision VALUES(?,?,?,?,?,?,?,NULL)').run('draft-1','founder-1','editorial-draft-create','approved','resend','a'.repeat(64),now+2000000);
  const claimDecision = async ({founderUserId, decisionId, now, action}) => db.prepare("UPDATE decision SET state='consumed',consumedAt=? WHERE id=? AND founderUserId=? AND action=? AND state='approved' AND expiresAt>? RETURNING *").get(now,decisionId,founderUserId,action,now);
  const input = { founderUserId:'founder-1', decisionId:'draft-1', claimDecision, key:keys.privateKey, now };
  const adapter = {prepare: q=>({bind:(...args)=>({all:async()=>({success:true,results:db.prepare(q).all(...args)})})})};
  return { db, input, keys, adapter };
}
test('one consumed founder decision signs one interoperable grant', async t=>{
  const s=await setup(t);
  const results=await Promise.all([issueEditorialDraftGrant(s.input),issueEditorialDraftGrant(s.input)]);
  assert.deepEqual(results.map(r=>r.state).sort(),['blocked','issued']);
  const envelope=results.find(r=>r.state==='issued').envelope;
  const g=JSON.parse(Buffer.from(envelope.payload,'base64url').toString());
  assert.equal(g.expiresAt,now+1800000);
  assert.equal(g.action,'editorial-draft-create');
  assert.equal(g.digest,'a'.repeat(64));
  assert.equal(await crypto.subtle.verify('Ed25519',s.keys.publicKey,Buffer.from(envelope.signature,'base64url'),new TextEncoder().encode(envelope.payload)),true);
});
test('wrong founder, expired, revoked, or social action cannot issue', async t=>{
  const s=await setup(t);
  assert.equal((await issueEditorialDraftGrant({...s.input,founderUserId:'other'})).state,'blocked');
  assert.equal((await issueEditorialDraftGrant({...s.input,now:now+2000000})).state,'blocked');
  s.db.exec("UPDATE decision SET state='revoked'");
  assert.equal((await issueEditorialDraftGrant(s.input)).state,'blocked');
  s.db.exec("UPDATE decision SET state='approved',action='social-publish'");
  assert.equal((await issueEditorialDraftGrant(s.input)).state,'blocked');
});
test('invalid signing key is rejected before consuming a decision', async t=>{
  const s=await setup(t);
  assert.equal((await issueEditorialDraftGrant({...s.input,key:s.keys.publicKey})).state,'blocked');
  assert.equal(s.db.prepare('SELECT state FROM decision').get().state,'approved');
});
test('storage ambiguity never produces a signed grant', async t=>{
  const s=await setup(t);
  const r=await issueEditorialDraftGrant({...s.input,claimDecision:async()=>{throw Error('lost acknowledgement')}});
  assert.deepEqual(r,{state:'needs_review'});
});
