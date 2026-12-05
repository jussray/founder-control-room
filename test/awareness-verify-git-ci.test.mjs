import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyGitCi } from '../src/awareness/verify-git-ci.mjs';
const sha='a'.repeat(40), other='b'.repeat(40);
const connection={projectId:'fcr',repository:'owner/repo',provider:'github'};
const claim={ref:'refs/heads/main',sha};
const requiredChecks=[{name:'core-proof',issuerId:'42'}];
const signal={id:'1',name:'core-proof',status:'passed',commitSha:sha,provider:'github',issuer:{kind:'app',id:'42'}};
function fixture({project={projectId:'fcr',locator:'owner/repo',provider:'github',isActive:true},refs=[sha,sha],signals=[signal]}={}){
  let reads=0;const calls=[];
  const provider={name:'github',getProject:async id=>{calls.push(['project',id]);return project;},resolveRef:async(id,ref)=>{calls.push(['ref',id,ref]);return refs[reads++];},listVerificationSignals:async(id,ref)=>{calls.push(['signals',id,ref]);return signals;}};
  return {provider,calls};
}
const run=(provider,overrides={})=>verifyGitCi({provider,connection,claim,requiredChecks,...overrides});
test('exact ref and unique trusted issuer check yield read-only verified receipt',async()=>{const f=fixture();const r=await run(f.provider);assert.equal(r.status,'VERIFIED');assert.equal(r.authorizesExecution,false);assert.deepEqual(f.calls,[['project','fcr'],['ref','fcr','main'],['signals','fcr',sha],['ref','fcr','main']]);assert.deepEqual(r.checks,[{name:'core-proof',id:'1',issuerId:'42'}]);});
test('wrong project mapping stops before ref or checks',async()=>{const f=fixture({project:{projectId:'fcr',locator:'owner/other',provider:'github',isActive:true}});assert.equal((await run(f.provider)).status,'CONFLICT');assert.equal(f.calls.length,1);});
test('wrong issuer, wrong head, duplicate or missing check never verifies',async()=>{for(const signals of [[{...signal,issuer:{kind:'app',id:'43'}}],[{...signal,commitSha:other}],[signal,{...signal,id:'2'}],[]]){const f=fixture({signals});assert.notEqual((await run(f.provider)).status,'VERIFIED');}});
test('pending, failed, cancelled and skipped checks never verify',async()=>{for(const status of ['queued','running','failed','cancelled','skipped','unknown'])assert.notEqual((await run(fixture({signals:[{...signal,status}]}).provider)).status,'VERIFIED');});
test('ref movement across evidence read fails closed',async()=>{const f=fixture({refs:[sha,other]});assert.equal((await run(f.provider)).status,'CONFLICT');});
test('provider error is unknown and cannot become a pass',async()=>{const f=fixture();f.provider.listVerificationSignals=async()=>{throw Error('private error')};const r=await run(f.provider);assert.equal(r.status,'UNKNOWN');assert.equal(JSON.stringify(r).includes('private error'),false);});
test('empty policy or invalid claim rejects before provider IO',async()=>{const f=fixture();for(const overrides of [{requiredChecks:[]},{claim:{ref:'refs/heads/main',sha:'main'}},{requiredChecks:[...requiredChecks,...requiredChecks]}])assert.equal((await run(f.provider,overrides)).status,'UNKNOWN');assert.equal(f.calls.length,0);});
