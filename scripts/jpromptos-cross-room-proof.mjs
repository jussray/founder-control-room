import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { planJPromptOSDistribution } from '../src/lib/jpromptosDistributionCampaign.ts';

const peers=[
  {role:'chief',commit:'330ef8b98d242af7801123c5d7666535c7113f17',path:'discovery/jpromptos-distribution-review.mjs',blob:'a94ff46c03de4dfec77651fcdc3ce0248349359b'},
  {role:'promptos',commit:'6068e2a579e8edcfabbf7b1a6554818cc47f409c',path:'workflows/continuity/jpromptos-distribution-review.mjs',blob:'048859d426b554058390b6ada52a5e19854c299d'},
  {role:'sol',commit:'45cf521205d44191ff105f847db3e01b5da39c78',path:'scripts/jpromptos-distribution-review.mjs',blob:'91b3df51f5f1fcf6979353fdad07929ecf2fef85'}
];
const hash=v=>createHash('sha256').update(v).digest('hex');
const source={repository:'jussray/promptos',commitSha:peers[1].commit,proofUrl:'https://github.com/jussray/promptos/commit/'+peers[1].commit,visibility:'public'};
const history=[{thesis:'Try repeatable AI workflows at no cost',publicPostUrl:'https://example.org/post/synthetic'}];
const plan=planJPromptOSDistribution(source);
const duplicate=planJPromptOSDistribution(source,[{thesis:plan.campaign.thesis,publicPostUrl:'https://example.org/post/repeat'}]);
const semantic=planJPromptOSDistribution(source,history,{model:'synthetic-test',candidate:{thesisSha256:hash(plan.campaign.thesis),vector:[1,0]},prior:[{publicPostUrl:history[0].publicPostUrl,thesisSha256:hash(history[0].thesis),vector:[1,0]}]});
const packets=[
  [plan,'HOLD_PENDING_HISTORY_AND_APPROVAL'],
  [duplicate,'HOLD_REPETITIVE_ANGLE'],
  [semantic,'HOLD_SEMANTIC_CANDIDATE']
];
const observations=[];
for(const peer of peers){
  const root=resolve('.proof-peers',peer.role);
  assert.equal(execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),peer.commit);
  const file=resolve(root,peer.path);
  const bytes=readFileSync(file);
  assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),peer.blob,'peer module changed');
  const {consumeJPromptOSReview}=await import(pathToFileURL(file).href);
  const states=[];
  for(const [packet,expected] of packets){
    assert.equal(packet.state,expected);
    const serialized=JSON.stringify(packet);
    const decoded=JSON.parse(serialized);
    const receipt=consumeJPromptOSReview(decoded);
    assert.equal(receipt.role,peer.role);
    assert.equal(receipt.state,expected);
    assert.equal(receipt.sourceReviewHash,packet.receipt.reviewHash);
    assert.equal(receipt.sourceCommitSha,source.commitSha);
    assert.equal(receipt.sourceAuthenticityVerified,false);
    assert.equal(receipt.authorizing,false);
    assert.equal(receipt.canPublish,false);
    assert.equal(receipt.evidenceClass,'CALLER_SUPPLIED_UNVERIFIED');
    const {continuityHash,...identity}=receipt;
    assert.equal(continuityHash,hash(JSON.stringify(identity)));
    assert.equal(consumeJPromptOSReview(JSON.parse(serialized)).continuityHash,continuityHash);
    const modified=JSON.parse(serialized);
    modified.partnerDrafts[0].copy+=' tampered';
    assert.throws(()=>consumeJPromptOSReview(modified),/JPROMPTOS_REVIEW_REJECTED/);
    const elevated=JSON.parse(serialized);
    elevated.authority.canPublish=true;
    assert.throws(()=>consumeJPromptOSReview(elevated),/JPROMPTOS_REVIEW_REJECTED/);
    const rebound=JSON.parse(serialized);
    rebound.receipt.source.commitSha='b'.repeat(40);
    assert.throws(()=>consumeJPromptOSReview(rebound),/JPROMPTOS_REVIEW_REJECTED/);
    states.push(expected);
  }
  observations.push({role:peer.role,commit:peer.commit,blob:peer.blob,states,verifiedCases:12});
}
console.log(JSON.stringify({contract:'fcr/jpromptos-cross-room-source-proof@v1',scope:'PINNED_SOURCE_FIXTURE_ONLY',sourceAuthenticityVerified:false,productionVerified:false,authorizing:false,peers:observations},null,2));
