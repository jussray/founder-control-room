import {describe,expect,it} from 'vitest';
import {verifyCodexRepairArtifact,prepareCodexCouncilInput} from './codexRepairArtifact.js';
const repository='jussray/founder-control-room',baseSha='a'.repeat(40),headSha='b'.repeat(40),runId=100;
const finding={repository,baseSha,headSha,headRef:'fix/example',pullRequest:12,reviewId:34,commentId:56,recurrenceFingerprint:'sha256:'+'c'.repeat(64)};
const fixture=()=>({
 run:{id:runId,path:'.github/workflows/codex-review-repair.yml',event:'workflow_dispatch',head_branch:'main',head_sha:baseSha,run_attempt:1,status:'completed',conclusion:'success',repository:{full_name:repository},head_repository:{full_name:repository},actor:{id:286642846},triggering_actor:{id:286642846}},
 jobs:{total_count:3,jobs:['repair','verify','archive-proof'].map(name=>({name,status:'completed',conclusion:'success',run_id:runId,head_sha:baseSha}))},
 artifacts:{total_count:1,artifacts:[{id:99,name:['codex-review-verified-handoff',headSha,12,34,56,100,1].join('-'),digest:'sha256:'+'d'.repeat(64),expired:false,size_in_bytes:100}]}
});
const verify=(f=fixture())=>verifyCodexRepairArtifact(finding,runId,f.run,f.jobs,f.artifacts);
describe('Codex repair artifact metadata and Council handoff',()=>{
 it('binds the exact run and finding without granting proof or authority',()=>{
   const witness=verify();
   const handoff=prepareCodexCouncilInput('mission',finding,witness);
   expect(witness.artifactId).toBe(99);
   expect(witness.artifactBytesVerified).toBe(false);
   expect(witness.archiveVerificationJobPassed).toBe(true);
   expect(witness.focusedRegressionIndependentlyVerified).toBe(false);
   expect(handoff.executionState).toBe('PREPARED_NOT_SENT');
   expect(handoff.participants).toHaveLength(2);
   expect(handoff.authorizesMerge).toBe(false);
   expect(handoff.executiveApproved).toBe(false);
 });
 it('rejects successful branch-only contract runs',()=>{
   const f=fixture();f.run.event='push';expect(()=>verify(f)).toThrow();
 });
 it('rejects wrong base, repo, actor or rerun',()=>{
   for(const mutate of [(f:ReturnType<typeof fixture>)=>{f.run.head_sha='e'.repeat(40)},(f:ReturnType<typeof fixture>)=>{f.run.head_repository.full_name='other/repo'},(f:ReturnType<typeof fixture>)=>{f.run.actor.id=5},(f:ReturnType<typeof fixture>)=>{f.run.run_attempt=2}]){
     const f=fixture();mutate(f);expect(()=>verify(f)).toThrow();
   }
 });
 it('rejects skipped verification or incomplete job evidence',()=>{
   const f=fixture();f.jobs.jobs[1].conclusion='skipped';expect(()=>verify(f)).toThrow();
   const g=fixture();g.jobs.total_count=4;expect(()=>verify(g)).toThrow();
   const h=fixture();h.jobs.jobs[2].conclusion='skipped';expect(()=>verify(h)).toThrow();
 });
 it('rejects unrelated, expired, ambiguous or unhashed artifacts',()=>{
   for(const mutate of [(f:ReturnType<typeof fixture>)=>{f.artifacts.artifacts[0].name='another-finding'},(f:ReturnType<typeof fixture>)=>{f.artifacts.artifacts[0].expired=true},(f:ReturnType<typeof fixture>)=>{f.artifacts.artifacts[0].digest=''},(f:ReturnType<typeof fixture>)=>{f.artifacts.artifacts.push({...f.artifacts.artifacts[0]});f.artifacts.total_count=2}]){
     const f=fixture();mutate(f);expect(()=>verify(f)).toThrow();
   }
 });
});

describe('Council handoff witness boundary',()=>{
 it('rejects substituted witness identity and authority flags',()=>{
   const witness=verify();
   for(const change of [{artifactName:'wrong-finding'},{runHeadSha:'e'.repeat(40)},{runId:101},{artifactDigest:'invalid'},{authorizesMerge:true},{artifactBytesVerified:true},{archiveVerificationJobPassed:false}]){
     expect(()=>prepareCodexCouncilInput('mission',finding,{...witness,...change} as typeof witness)).toThrow('codex_council_witness_mismatch');
   }
 });
 it('does not serialize unexpected witness fields',()=>{
   const witness={...verify(),extra:'untrusted payload'};
   expect(JSON.parse(prepareCodexCouncilInput('mission',finding,witness).seed).witness).not.toHaveProperty('extra');
 });
});
