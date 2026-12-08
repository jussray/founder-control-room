import test from 'node:test';
import assert from 'node:assert/strict';
import { findMergeProvenance } from './direct-push-provenance.mjs';

const repository = 'jussray/founder-control-room';
const fixtures = [
  ['6b538a375c673bc6a403154a66d3362243e28cf9', 1250, 'Export frameworks, automations and tasks'],
  ['f2a6692490ec4189301437157ee61d3e6df02c7e', 1006, 'FCR Browser Operator v1'],
];
const [sha, number, title] = fixtures[0];
const pull = (sha, number) => ({ number, state:'closed', merged:true,
  merged_at:'2026-12-02T18:31:10Z', merge_commit_sha:sha,
  base:{ref:'main',repo:{full_name:repository}} });
function scenario({ sha, number, title, pr = pull(sha, number), associated = [] }) {
  return findMergeProvenance({ repository, sha, attempts:2, api:async path=>{
    if (path.includes('/pulls?')) return associated;
    if (path.startsWith('commits/')) return { sha, commit: { message:title + ' (#' + number + ')' }};
    if (path === 'pulls/' + number) return pr;
    throw Error('Unexpected request');
  }});
}
for (const [sha,number,title] of fixtures) {
  test('recovers provider-verified historical merge #' + number, async () =>
    assert.deepEqual(await scenario({sha,number,title}),{status:'MERGED',pull:number}));
}
test('wrong SHA, target repo, branch, or unmerged lookup cannot clear an alert',async()=>{
  for (const pr of [
    {...pull(sha,number),merge_commit_sha:'b'.repeat(40)},
    {...pull(sha,number),base:{ref:'test',repo:{full_name:repository}}},
    {...pull(sha,number),base:{ref:'main',repo:{full_name:'someone/else'}}},
    {...pull(sha,number),merged:false,merged_at:null},
  ]) assert.equal((await scenario({sha,number,title,pr,associated:[pr]})).status,'NOT_VERIFIED');
});
test('absent evidence is not confirmed direct-push evidence',async()=>{
  const r=await findMergeProvenance({repository,sha,attempts:1,api:async p=>p.includes('/pulls?')?[]:
    {sha,commit:{message:'no suffix'}}});
  assert.equal(r.status,'NOT_VERIFIED');
});
test('provider failures are distinct from an empty successful response',async()=>{
  const r=await findMergeProvenance({repository,sha,attempts:1,api:async()=>{throw Error('403');}});
  assert.equal(r.status,'PROVIDER_UNAVAILABLE');
});
