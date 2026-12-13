import type { CodexFindingObservation } from './codexRepairProposal.js';

export interface CodexRepairArtifactWitness {
  runId:number;
  artifactId:number;
  artifactDigest:string;
  artifactName:string;
  runHeadSha:string;
  runAttempt:1;
  source:'github_actions_metadata';
  artifactBytesVerified:false;
  archiveVerificationJobPassed:true;
  focusedRegressionIndependentlyVerified:false;
  authorizesMerge:false;
  authorizesDeploy:false;
}

export function verifyCodexRepairArtifact(
  finding:CodexFindingObservation, runId:number, rawRun:unknown, rawJobs:unknown, rawArtifacts:unknown,
):CodexRepairArtifactWitness {
  const blocked=()=>{throw Error('codex_repair_artifact_unverified');};
  const record=(v:unknown):Record<string,unknown>=>{
    if(!v||typeof v!=='object'||Array.isArray(v))return blocked();
    return v as Record<string,unknown>;
  };
  const run=record(rawRun);
  if(finding.repository!=='jussray/founder-control-room'||!Number.isSafeInteger(runId)||runId<=0
    ||run.id!==runId||run.path!=='.github/workflows/codex-review-repair.yml'
    ||run.event!=='workflow_dispatch'||run.head_branch!=='main'||run.head_sha!==finding.baseSha
    ||run.run_attempt!==1||run.status!=='completed'||run.conclusion!=='success'
    ||record(run.repository).full_name!==finding.repository||record(run.head_repository).full_name!==finding.repository
    ||record(run.actor).id!==286642846||record(run.triggering_actor).id!==286642846)blocked();
  const jobs=record(rawJobs),artifacts=record(rawArtifacts);
  if(!Array.isArray(jobs.jobs)||jobs.total_count!==jobs.jobs.length||jobs.jobs.length>100
    ||!Array.isArray(artifacts.artifacts)||artifacts.total_count!==artifacts.artifacts.length||artifacts.artifacts.length>100)return blocked();
  for(const name of ['repair','verify','archive-proof']){
    const matched=jobs.jobs.map(record).filter(j=>j.name===name);
    if(matched.length!==1||matched[0].status!=='completed'||matched[0].conclusion!=='success'
      ||matched[0].run_id!==runId||matched[0].head_sha!==finding.baseSha)blocked();
  }
  const artifactName=['codex-review-verified-handoff',finding.headSha,finding.pullRequest,finding.reviewId,finding.commentId,runId,1].join('-');
  const matched=artifacts.artifacts.map(record).filter(v=>v.name===artifactName);
  if(matched.length!==1)return blocked();
  const artifact=matched[0],artifactId=artifact.id,artifactDigest=artifact.digest,bytes=artifact.size_in_bytes;
  if(typeof artifactId!=='number'||!Number.isSafeInteger(artifactId)||artifactId<=0||artifact.expired!==false
    ||typeof artifactDigest!=='string'||!/^sha256:[a-f0-9]{64}$/.test(artifactDigest)
    ||typeof bytes!=='number'||!Number.isSafeInteger(bytes)||bytes<=0||bytes>1048576)return blocked();
  return {runId,artifactId,artifactDigest,artifactName,runHeadSha:finding.baseSha,runAttempt:1,source:'github_actions_metadata',artifactBytesVerified:false,archiveVerificationJobPassed:true,focusedRegressionIndependentlyVerified:false,authorizesMerge:false,authorizesDeploy:false};
}

export function prepareCodexCouncilInput(missionId:string,finding:CodexFindingObservation,witness:CodexRepairArtifactWitness){
  const expectedName=['codex-review-verified-handoff',finding.headSha,finding.pullRequest,finding.reviewId,finding.commentId,witness?.runId,1].join('-');
  if(!witness||finding.repository!=='jussray/founder-control-room'||!Number.isSafeInteger(witness.runId)||witness.runId<=0
    ||!Number.isSafeInteger(witness.artifactId)||witness.artifactId<=0||witness.artifactName!==expectedName
    ||witness.runHeadSha!==finding.baseSha||witness.runAttempt!==1||witness.source!=='github_actions_metadata'
    ||typeof witness.artifactDigest!=='string'||!/^sha256:[a-f0-9]{64}$/.test(witness.artifactDigest)
    ||witness.artifactBytesVerified!==false||witness.archiveVerificationJobPassed!==true
    ||witness.focusedRegressionIndependentlyVerified!==false||witness.authorizesMerge!==false||witness.authorizesDeploy!==false)
    throw Error('codex_council_witness_mismatch');
  const boundWitness:CodexRepairArtifactWitness={runId:witness.runId,artifactId:witness.artifactId,
    artifactDigest:witness.artifactDigest,artifactName:expectedName,runHeadSha:finding.baseSha,runAttempt:1,
    source:'github_actions_metadata',artifactBytesVerified:false,archiveVerificationJobPassed:true,
    focusedRegressionIndependentlyVerified:false,authorizesMerge:false,authorizesDeploy:false};
  return {
    missionId,
    contract:'fcr/codex-council-handoff@v1',
    executionState:'PREPARED_NOT_SENT',
    sourceRef:'github-actions:'+finding.repository+':'+witness.runId+':'+witness.artifactId,
    goal:'Review this Codex repair candidate evidence. Identify missing independent regression and full CI proof; do not authorize a merge or deployment.',
    seed:JSON.stringify({repository:finding.repository,pullRequest:finding.pullRequest,baseSha:finding.baseSha,headSha:finding.headSha,reviewId:finding.reviewId,commentId:finding.commentId,recurrenceFingerprint:finding.recurrenceFingerprint,witness:boundWitness,artifactBytesVerified:false,remoteCommitVerified:false,fullCiVerified:false}),
    participants:['claude-code','muse'],
    capability:'review',
    sensitivity:'internal',
    tokenPolicy:'bounded_two_seat_advisory_review',
    artifactBytesVerified:false,
    councilApproved:false,
    executiveApproved:false,
    authorizesMerge:false,
    authorizesDeploy:false,
    nextGate:'INDEPENDENT_ARTIFACT_CONTENT_AND_EXACT_HEAD_REVIEW',
  } as const;
}
