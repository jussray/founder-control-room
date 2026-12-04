import { createHash } from 'node:crypto';

export interface CodexFindingSubject {
  pullRequest: number;
  reviewId: number;
  commentId: number;
  baseSha: string;
  headSha: string;
}
export interface CodexFindingObservation extends CodexFindingSubject {
  repository: string;
  headRef: string;
  recurrenceFingerprint: string;
}
const positiveId = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x > 0;
const validSha = (x: unknown): x is string => typeof x === 'string' && /^[a-f0-9]{40}$/.test(x) && !/^0{40}$/.test(x);
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export function parseCodexFindingSubject(raw: unknown): CodexFindingSubject {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('invalid_codex_subject');
  const v = raw as Record<string, unknown>;
  const keys = ['pullRequest','reviewId','commentId','baseSha','headSha'];
  if (Object.keys(v).length !== keys.length || keys.some(key => !Object.hasOwn(v,key))
    || !positiveId(v.pullRequest) || !positiveId(v.reviewId) || !positiveId(v.commentId)
    || !validSha(v.baseSha) || !validSha(v.headSha) || v.baseSha === v.headSha) throw Error('invalid_codex_subject');
  return {pullRequest:v.pullRequest,reviewId:v.reviewId,commentId:v.commentId,baseSha:v.baseSha,headSha:v.headSha};
}

type Actor = {id?: number;login?: string;type?: string} | null;
// GitHub returns null for a review without a bound commit; it is never current-head evidence.
type Review = {id:number;state:string;commit_id?:string|null;user:Actor};
type Comment = {id:number;pull_request_review_id?:number|null;commit_id?:string;path:string;body:string;pull_request_url:string;user:Actor};
type Pull = {number:number;state:string;draft?:boolean;head:{ref:string;sha:string;repo:{full_name:string}|null};base:{ref:string;sha:string;repo:{full_name:string}|null}};
const codexActor = (actor: Actor) => actor?.id === 199175422 && actor.login === 'chatgpt-codex-connector[bot]' && actor.type === 'Bot';

export function verifyCodexFinding(repository:string, subject:CodexFindingSubject, pr:Pull, review:Review, comment:Comment, liveBase:string, liveHead:string):CodexFindingObservation {
  const s=parseCodexFindingSubject(subject);
  const blocked=()=>{throw Error('codex_finding_unverified_or_stale');};
  if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) || pr.number!==s.pullRequest || pr.state!=='open'||pr.draft!==false
    ||pr.base.ref!=='main'||pr.base.repo?.full_name!==repository||pr.head.repo?.full_name!==repository
    ||pr.head.ref==='main'||pr.head.ref==='master'||pr.head.sha!==s.headSha||pr.base.sha!==s.baseSha
    ||liveBase!==s.baseSha||liveHead!==s.headSha||review.id!==s.reviewId||review.commit_id!==s.headSha
    ||!['COMMENTED','CHANGES_REQUESTED'].includes(review.state)||!codexActor(review.user)||!codexActor(comment.user)
    ||comment.id!==s.commentId||comment.pull_request_review_id!==s.reviewId||comment.commit_id!==s.headSha
    ||typeof comment.path!=='string'||comment.path.length<1||comment.path.length>4096
    ||typeof comment.body!=='string'||!comment.body.trim()||comment.body.length>65536)blocked();
  let commentPrPath:string;
  try{commentPrPath=new URL(comment.pull_request_url).pathname;}catch{throw Error('codex_finding_unverified_or_stale');}
  if(commentPrPath!=='/repos/'+repository+'/pulls/'+s.pullRequest)blocked();
  return {...s,repository,headRef:pr.head.ref,recurrenceFingerprint:'sha256:'+sha256(JSON.stringify([repository,comment.path,comment.body.trim().replace(/\s+/g,' ')]))};
}

export function buildCodexProposal(projectId:string, finding:CodexFindingObservation) {
  const subject=parseCodexFindingSubject({pullRequest:finding.pullRequest,reviewId:finding.reviewId,commentId:finding.commentId,baseSha:finding.baseSha,headSha:finding.headSha});
  if(!/^[a-f0-9-]{36}$/i.test(projectId)||!/^sha256:[a-f0-9]{64}$/.test(finding.recurrenceFingerprint)
    ||!finding.headRef||finding.headRef==='main'||finding.headRef==='master')throw Error('invalid_codex_proposal');
  const fingerprint=sha256(JSON.stringify([projectId,finding.repository,subject.pullRequest,subject.baseSha,subject.headSha,subject.reviewId,subject.commentId]));
  // Deterministic UUID-shaped primary key, with version 8 and RFC variant.
  const id=fingerprint.slice(0,8)+'-'+fingerprint.slice(8,12)+'-8'+fingerprint.slice(13,16)+'-a'+fingerprint.slice(17,20)+'-'+fingerprint.slice(20,32);
  const policy={source:'codex_pr_review',repository:finding.repository,pull_request:subject.pullRequest,review_id:subject.reviewId,comment_id:subject.commentId,base_sha:subject.baseSha,source_commit:subject.headSha,source_ref:finding.headRef,recurrence_fingerprint:finding.recurrenceFingerprint,proposal_fingerprint:'sha256:'+fingerprint,authority:'proposal_only',mutation_authorized:false,repair_verified:false,independent_review_verified:false,council_approved:false,executive_approved:false,production_verified:false};
  return {id,project_id:projectId,title:'Codex review repair proposal #'+subject.pullRequest+' / '+subject.commentId,description:'Provider-observed inline review finding. Reproduce the defect, add regression coverage, and verify the exact candidate before independent review and founder approval. No execution authority is granted.',status:'proposed',base_ref:finding.headRef,risk_level:'high',builder_agent:'codex',policy_snapshot:policy};
}

/** No generic route can promote a Codex-source mission. A dedicated verified transition does not yet exist. */
export function isCodexProposalHeld(policy: unknown): boolean {
  return !!policy && typeof policy === 'object' && !Array.isArray(policy)
    && (policy as Record<string, unknown>).source === 'codex_pr_review';
}

export const CODEX_PROPOSAL_HOLD = {
  code: 'CODEX_PROPOSAL_EVIDENCE_REQUIRED',
  error: 'Codex review proposal requires independently verified repair evidence and a dedicated authority transition before Council or approval execution.',
} as const;
