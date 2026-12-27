/** Pure projection for the existing founder notification queue. No DB, provider, or dispatch authority.
 * R3 collector and project scope must be resolved by the trusted host; never expose this as a route.
 * Current GitHub-only queue has no atomic cross-source incident claim. Hold all proposed source
 * change reminders until such a claim is independently implemented and reviewed.
 */
import { createHash } from 'node:crypto';
import type { TrackResult } from '../mcp/github-truth/commitDiffLedger.js';
import type { FounderNotificationIntent } from './founderNotificationIntent.js';

export interface ReminderProjectScope {
  authority: 'native-fcr-project-connection';
  accountRole: 'platform_owner';
  ownerUserId: string;
  ownerWorkspaceId: string;
  projectWorkspaceId: string;
  projectId: string;
  repository: string;
  repositoryId: number;
}
export interface ExistingFounderEvent {
  authority: 'native-fcr-project-events';
  projectId: string;
  workspaceId: string;
  repositoryId: number;
  projectEventId: string;
  sourceEventId: string;
  intent: FounderNotificationIntent;
}
const CONTRACT = 'fcr/source-change-reminder-proposal@v1';
const KINDS = ['workflow_passed','workflow_failed','workflow_recovered','pull_request_merged','deployment_succeeded'];
const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REPO = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const uuid = (v: unknown): v is string => typeof v === 'string' && v.length===36 && UUID.test(v) && v !== '00000000-0000-0000-0000-000000000000';
const fullSha = (v: unknown): v is string => typeof v === 'string' && v.length===40 && SHA.test(v) && !/^0{40}$/.test(v);
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const exactRepo = (v: unknown): v is string => typeof v === 'string' && v===v.trim() && REPO.test(v) && v.toLowerCase() !== 'jussray/jbh-private';
function exactTime(v: unknown): v is string {
  try { return typeof v === 'string' && v.length===24 && new Date(v).toISOString() === v; } catch { return false; }
}
const FILE_STATUSES = ['added','modified','removed','renamed','copied','changed'];
const LOGIN = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})|[A-Za-z0-9][A-Za-z0-9-]{0,38}\[bot\])$/;
function fields(value: unknown, required: readonly string[], optional: readonly string[] = []): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if(Object.getPrototypeOf(value)!==Object.prototype&&Object.getPrototypeOf(value)!==null)return false;
  const keys = Reflect.ownKeys(value);
  return keys.every(k => typeof k === 'string' && (required.includes(k)||optional.includes(k)) &&
    'value' in Object.getOwnPropertyDescriptor(value,k)! && Object.getOwnPropertyDescriptor(value,k)!.enumerable) && required.every(k=>Object.hasOwn(value,k));
}
function dense(value: unknown, max: number): boolean {
  if (!Array.isArray(value)||value.length>max||Reflect.ownKeys(value).length!==value.length+1) return false;
  for(let i=0;i<value.length;i++) if(!Object.hasOwn(value,i)||!('value' in Object.getOwnPropertyDescriptor(value,i)!)||!Object.getOwnPropertyDescriptor(value,i)!.enumerable)return false;
  return true;
}
function safePath(v: unknown): v is string {
  return typeof v==='string'&&v.length>=1&&v.length<=512&&/^[A-Za-z0-9._ /+()-]+$/.test(v)&&
    v.split('/').every(s=>s&&s!=='.'&&s!=='..'&&s.trim()===s&&!s.endsWith('.'))&&
    !/(?:gh[pousr]_|github_pat_|sk-[A-Za-z0-9_-]{12,}|AKIA[A-Z0-9]{16}|-----BEGIN|[A-Fa-f0-9]{64,})/i.test(v);
}
function branch(v: unknown): v is string {
  return typeof v==='string'&&v.length<=255&&/^[A-Za-z0-9._/-]+$/.test(v)&&v.split('/').every(p=>p&&p!=='.'&&p!=='..');
}
function validObservation(o: Extract<TrackResult,{state:'inserted'}>['observation']): boolean {
  if(!fields(o,['contract','visibility','repository','repositoryId','sourceAuthority','commitSha','parentShas','observedDefaultBranch','observedDefaultBranchHead','authoredAt','committedAt','authorAccount','observedAt','files','counts','coverage','deployment','evidenceId','metadataDigest','reminder'])||
    !branch(o.observedDefaultBranch)||!fullSha(o.observedDefaultBranchHead)||
    (o.authoredAt!==null&&!exactTime(o.authoredAt))||(o.committedAt!==null&&!exactTime(o.committedAt))||
    !dense(o.parentShas,32)||o.parentShas.some(s=>!fullSha(s)||s===o.commitSha)||new Set(o.parentShas).size!==o.parentShas.length||
    !dense(o.files,299)||!fields(o.counts,['files','additions','deletions','changes'])||
    !count(o.counts.files)||o.counts.files!==o.files.length||!count(o.counts.additions)||!count(o.counts.deletions)||!count(o.counts.changes)||
    !fields(o.reminder,['kind','delivery','ownerOnly','key','evidenceUrl']))return false;
  if(o.authorAccount!==null&&(!fields(o.authorAccount,['login','kind','attribution'])||typeof o.authorAccount.login!=='string'||
    !LOGIN.test(o.authorAccount.login)||!['User','Bot'].includes(o.authorAccount.kind)||
    o.authorAccount.attribution!=='github-account-association-not-signature'))return false;
  let additions=0,deletions=0,changes=0,prior:string|null=null;
  for(const f of o.files){
    if(!fields(f,['path','status','previousPath','additions','deletions','changes'])||!safePath(f.path)||
      (prior!==null&&prior>=f.path)||!FILE_STATUSES.includes(f.status)||
      (f.previousPath!==null&&!safePath(f.previousPath))||f.previousPath===f.path||
      ((f.status==='renamed'||f.status==='copied')!==Boolean(f.previousPath))||
      !count(f.additions)||!count(f.deletions)||!count(f.changes)||f.changes!==f.additions+f.deletions)return false;
    prior=f.path;additions+=f.additions;deletions+=f.deletions;changes+=f.changes;
  }
  return [additions,deletions,changes].every(Number.isSafeInteger)&&additions===o.counts.additions&&
    deletions===o.counts.deletions&&changes===o.counts.changes&&changes===additions+deletions;
}
function label(v: unknown): v is string {
  return typeof v==='string'&&Boolean(v.trim())&&v.length<=255&&!/[\x00-\x1f\x7f]/.test(v);
}
function canonicalNumber(v: string|undefined): number|null {
  if(typeof v!=='string')return null;
  const n=Number(v);
  return positive(n)&&String(n)===v?n:null;
}
function validExistingIntent(intent: FounderNotificationIntent, repository: string): boolean {
  if(!fields(intent,['key','kind','repository','commitSha','occurredAt','evidenceUrl'],['branch','environment','workflowName','recoveryEvidenceUrl'])||
    intent.repository!==repository||!fullSha(intent.commitSha)||!exactTime(intent.occurredAt)||!KINDS.includes(intent.kind)||
    typeof intent.key!=='string'||intent.key.length>512||(intent.branch!==undefined&&!label(intent.branch))||
    (intent.workflowName!==undefined&&!label(intent.workflowName)))return false;
  const prefix='github:'+repository.toLowerCase()+':',url='https://github.com/'+repository;
  if(!intent.key.startsWith(prefix))return false;
  const parts=intent.key.slice(prefix.length).split(':');
  if(intent.kind==='workflow_passed'||intent.kind==='workflow_failed'||intent.kind==='workflow_recovered'){
    const id=canonicalNumber(parts[1]),attempt=canonicalNumber(parts[2]);
    if(parts.length!==3||parts[0]!=='workflow'||!id||!attempt||intent.environment!==undefined||
      intent.evidenceUrl!==url+'/actions/runs/'+id+'/attempts/'+attempt)return false;
    return intent.kind==='workflow_recovered'
      ?attempt>1&&intent.recoveryEvidenceUrl===url+'/actions/runs/'+id+'/attempts/'+(attempt-1)
      :intent.recoveryEvidenceUrl===undefined;
  }
  if(intent.workflowName!==undefined||intent.recoveryEvidenceUrl!==undefined)return false;
  const id=canonicalNumber(parts[1]);
  if(parts.length!==3||!id)return false;
  return intent.kind==='pull_request_merged'
    ?parts[0]==='pr'&&parts[2]==='merged'&&intent.environment===undefined&&intent.evidenceUrl===url+'/pull/'+id
    :parts[0]==='deployment'&&parts[2]==='success'&&intent.branch===undefined&&label(intent.environment)&&intent.evidenceUrl===url+'/deployments';
}
function intentFingerprint(intent: FounderNotificationIntent): string {
  return hash(JSON.stringify([intent.key,intent.kind,intent.repository,intent.commitSha,intent.occurredAt,
    intent.evidenceUrl,intent.branch??null,intent.environment??null,intent.workflowName??null,intent.recoveryEvidenceUrl??null]));
}
const held = (reason: 'collector_unverified'|'scope_unverified'|'receipt_unverified'|'event_readback_unverified') =>
  ({ state:'held' as const, reason, delivery:'not-sent' as const, queueState:'not-enqueued' as const, dispatchAuthorized:false as const });

/** Does NOT accept raw caller metadata or confer verification/authority. An existing event
 * observation is a coalescing candidate only, not a durable claim or proof that a device received it.
 */
export function projectCommitDiffReminder(result: TrackResult, scope: ReminderProjectScope | null,
  existingEvents: readonly ExistingFounderEvent[] | null) {
  try {
    if (result?.state !== 'inserted' || result.reminderReady !== true ||
      result.observation?.sourceAuthority !== 'native-github-authenticated') return held('collector_unverified');
    const o = result.observation;
    if (!scope || !fields(scope,['authority','accountRole','ownerUserId','ownerWorkspaceId','projectWorkspaceId','projectId','repository','repositoryId']) || scope.authority !== 'native-fcr-project-connection' || scope.accountRole !== 'platform_owner' ||
      !uuid(scope.ownerUserId) || !uuid(scope.ownerWorkspaceId) || !uuid(scope.projectWorkspaceId) ||
      !uuid(scope.projectId) || scope.ownerWorkspaceId !== scope.projectWorkspaceId ||
      !exactRepo(scope.repository) || scope.repository !== o.repository ||
      !positive(scope.repositoryId) || scope.repositoryId !== o.repositoryId) return held('scope_unverified');
    const identity = {contract:o.contract,repositoryId:o.repositoryId,sourceAuthority:o.sourceAuthority,commitSha:o.commitSha};
    const metadata = {repository:o.repository,commitSha:o.commitSha,parentShas:o.parentShas,authoredAt:o.authoredAt,
      committedAt:o.committedAt,authorAccount:o.authorAccount,files:o.files,counts:o.counts};
    if (o.contract !== 'fcr/commit-diff-observation@v1' || o.visibility !== 'owner-private' ||
      o.coverage !== 'complete-exact-commit-file-metadata' || o.deployment !== 'not-verified-by-this-observation' ||
      !validObservation(o) || !fullSha(o.commitSha) || !exactTime(o.observedAt) || typeof o.evidenceId!=='string'||o.evidenceId.length!==64||!DIGEST.test(o.evidenceId)||typeof o.metadataDigest!=='string'||o.metadataDigest.length!==64||!DIGEST.test(o.metadataDigest) ||
      hash(JSON.stringify(identity)) !== o.evidenceId || hash(JSON.stringify(metadata)) !== o.metadataDigest ||
      !Array.isArray(o.files) || o.files.length >= 300 || !count(o.counts.files) || o.counts.files !== o.files.length ||
      !count(o.counts.additions)||!count(o.counts.deletions)||!count(o.counts.changes)||o.counts.changes!==o.counts.additions+o.counts.deletions ||
      o.reminder.kind !== 'source_change_observed' || o.reminder.ownerOnly !== true || o.reminder.delivery !== 'not-sent' ||
      o.reminder.key !== 'commit-diff:'+o.evidenceId ||
      o.reminder.evidenceUrl !== 'https://github.com/'+o.repository+'/commit/'+o.commitSha) return held('receipt_unverified');
    if (!dense(existingEvents,100)) return held('event_readback_unverified');
    const matching: string[] = [];
    const eventIdentities=new Map<string,string>(), sourceIdentities=new Map<string,string>();
    for (const e of existingEvents as readonly ExistingFounderEvent[]) {
      // These readbacks must already be host-authorized and scoped to the same repository/project/tenant.
      // Missing/cross-scope/ambiguous receipts are a hold, never proof of absence.
      if (!fields(e,['authority','projectId','workspaceId','repositoryId','projectEventId','sourceEventId','intent']) || e?.authority !== 'native-fcr-project-events' || e.projectId !== scope.projectId ||
        e.workspaceId !== scope.ownerWorkspaceId || e.repositoryId !== o.repositoryId ||
        !uuid(e.projectEventId) || !e.intent || !validExistingIntent(e.intent,o.repository) ||
        e.sourceEventId !== 'founder-notification:'+hash(e.intent.key)) return held('event_readback_unverified');
      const fingerprint=intentFingerprint(e.intent);
      const eventIdentity=e.sourceEventId+':'+fingerprint,sourceIdentity=e.projectEventId+':'+fingerprint;
      if((eventIdentities.has(e.projectEventId)&&eventIdentities.get(e.projectEventId)!==eventIdentity)||
        (sourceIdentities.has(e.sourceEventId)&&sourceIdentities.get(e.sourceEventId)!==sourceIdentity))return held('event_readback_unverified');
      eventIdentities.set(e.projectEventId,eventIdentity);sourceIdentities.set(e.sourceEventId,sourceIdentity);
      if (e.intent.commitSha === o.commitSha) matching.push(e.projectEventId);
    }
    const privateDetail = {
      repository:o.repository, repositoryId:o.repositoryId, commitSha:o.commitSha, observedAt:o.observedAt,
      evidenceId:o.evidenceId, metadataDigest:o.metadataDigest, fileCount:o.counts.files,
      evidenceUrl:o.reminder.evidenceUrl, deployment:'not-verified-by-this-observation' as const,
    };
    return {contract:CONTRACT, state:matching.length?'coalesce-candidate' as const:'held' as const,
      reason:matching.length?'existing-exact-commit-receipt' as const:'atomic-cross-source-claim-required' as const,
      visibility:'owner-private' as const, projectId:scope.projectId, workspaceId:scope.ownerWorkspaceId,
      correlationKey:'source-commit:'+hash(JSON.stringify([scope.ownerWorkspaceId,scope.repositoryId,o.commitSha])),
      proposedIntentKey:o.reminder.key, privateDetail,
      existingProjectEventIds:[...new Set(matching)].sort(),
      delivery:'not-sent' as const, queueState:'not-enqueued' as const, dispatchAuthorized:false as const,
      // Generic proposed category only. Existing v1 transport does not accept this category yet.
      lockScreenCategory:'FCR · Source change observed',
      lockScreenBody:'Open Founder Control Room for evidence.',
    };
  } catch { return held('receipt_unverified'); }
}
