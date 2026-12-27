/** Owner-private GitHub exact-commit metadata projection. No provider calls or public route. */
import { createHash } from 'node:crypto';

const CONTRACT = 'fcr/commit-diff-observation@v1';
const PAGE_SIZE = 100;
const MAX_PAGES = 3;
const SHA = /^[a-f0-9]{40}$/i;
const REPO = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;
const LOGIN = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})|[A-Za-z0-9][A-Za-z0-9-]{0,38}\[bot\])$/;
const STATUSES = ['added', 'modified', 'removed', 'renamed', 'copied', 'changed'] as const;
type FileStatus = typeof STATUSES[number];
type RecordValue = Record<string, unknown>;

/** Host-authenticated founder scope, never a client/user-supplied identity assertion. */
export interface OwnerDiffScope {
  repository: string;
  repositoryId: number;
  visibility: 'owner-private';
  permission: 'diff-metadata-read';
  sourceAuthority: 'native-github-authenticated' | 'owner-supplied-native-metadata-unverified';
  commitSha: string;
  defaultBranch: string;
  initialHeadSha: string;
  finalHeadSha: string;
  ancestry: 'exact-head-or-proven-ancestor';
}
export interface DiffFile {
  path: string;
  status: FileStatus;
  previousPath: string | null;
  additions: number;
  deletions: number;
  changes: number;
}
export interface CommitDiffObservation {
  contract: typeof CONTRACT;
  visibility: 'owner-private';
  repository: string;
  repositoryId: number;
  sourceAuthority: OwnerDiffScope['sourceAuthority'];
  commitSha: string;
  parentShas: readonly string[];
  observedDefaultBranch: string;
  observedDefaultBranchHead: string;
  authoredAt: string | null;
  committedAt: string | null;
  authorAccount: { login: string; kind: 'User' | 'Bot'; attribution: 'github-account-association-not-signature' } | null;
  observedAt: string;
  files: readonly DiffFile[];
  counts: { files: number; additions: number; deletions: number; changes: number };
  coverage: 'complete-exact-commit-file-metadata';
  deployment: 'not-verified-by-this-observation';
  evidenceId: string;
  metadataDigest: string;
  reminder: { kind: 'source_change_observed'; delivery: 'not-sent'; ownerOnly: true; key: string; evidenceUrl: string };
}
export type AppendResult = { state: 'inserted' | 'duplicate' | 'conflict'; evidenceId: string; metadataDigest: string };
export interface CommitDiffDeps {
  /** Returns null unless the authenticated founder and repository grant are exact. Reject restricted repositories. */
  resolveOwnerScope(repository: string, exactCommit: string): Promise<OwnerDiffScope | null>;
  /** Trusted GitHub read adapter: GET exact commit, project repository ID and Link pagination before stripping response. */
  readExactCommitPage(scope: OwnerDiffScope, sha: string, page: number, perPage: number): Promise<unknown>;
  /** Atomic append only: unique evidenceId, original immutable row, compare digest on duplicate. Never update/delete. */
  appendOnce(observation: CommitDiffObservation): Promise<AppendResult>;
  now(): Date;
}
export type TrackResult = { state: 'inserted'; observation: CommitDiffObservation; reminderReady: boolean }
  | { state: 'duplicate'; evidenceId: string; metadataDigest: string; reminderReady: false }
  | { state: 'unverified'; reason: 'invalid_request' | 'scope_denied' | 'provider_unavailable' | 'incomplete_metadata' | 'persistence_unverified' };

function fail(reason: Extract<TrackResult, {state:'unverified'}>['reason']): TrackResult { return { state: 'unverified', reason }; }
function record(v: unknown): RecordValue | null { return v && typeof v === 'object' && !Array.isArray(v) ? v as RecordValue : null; }
function fullSha(v: unknown): string | null { return typeof v === 'string' && SHA.test(v) && !/^0{40}$/.test(v) ? v.toLowerCase() : null; }
function integer(v: unknown): v is number { return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0; }
function timestamp(v: unknown): string | null {
  if (v === null) return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v)) throw Error('invalid_timestamp');
  const normalized = new Date(v).toISOString();
  if (normalized !== (v.includes('.') ? v : v.replace('Z','.000Z'))) throw Error('invalid_timestamp');
  return normalized;
}
function safePath(v: unknown): string | null {
  // Metadata only. Refuse potentially sensitive/noncanonical names rather than persist or echo them.
  if (typeof v !== 'string' || v.length < 1 || v.length > 512 || !/^[A-Za-z0-9._ /+()-]+$/.test(v)
    || v.split('/').some(s => !s || s === '.' || s === '..' || s.trim() !== s || s.endsWith('.'))
    || /(?:gh[pousr]_|github_pat_|sk-[A-Za-z0-9_-]{12,}|AKIA[A-Z0-9]{16}|-----BEGIN|[A-Fa-f0-9]{64,})/i.test(v)) return null;
  return v;
}
function dense(v: unknown, max: number): unknown[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  for (let i=0;i<v.length;i++) if (!Object.hasOwn(v,i) || !('value' in Object.getOwnPropertyDescriptor(v,i)!)) return null;
  return v;
}
function validScope(scope: OwnerDiffScope|null,repository:string,sha:string): scope is OwnerDiffScope {
  if(!scope||scope.repository!==repository||!integer(scope.repositoryId)||scope.repositoryId===0||scope.visibility!=='owner-private'||scope.permission!=='diff-metadata-read'||!['native-github-authenticated','owner-supplied-native-metadata-unverified'].includes(scope.sourceAuthority)||repository.toLowerCase()==='jussray/jbh-private')return false;
  const initial=fullSha(scope.initialHeadSha),final=fullSha(scope.finalHeadSha);
  return scope.commitSha===sha&&scope.ancestry==='exact-head-or-proven-ancestor'&&Boolean(initial)&&initial===final&&typeof scope.defaultBranch==='string'&&scope.defaultBranch.length<=255&&/^[A-Za-z0-9._/-]+$/.test(scope.defaultBranch)&&scope.defaultBranch.split('/').every(p=>p&&p!=='.'&&p!=='..');
}
function digest(v: unknown): string { return createHash('sha256').update(JSON.stringify(v)).digest('hex'); }
function parsePage(value: unknown, scope: OwnerDiffScope, sha: string, requestedPage: number) {
  const p=record(value);
  if (!p || p.repositoryId !== scope.repositoryId || p.repository !== scope.repository || fullSha(p.sha)!==sha || p.page!==requestedPage||p.coverageState!=='complete-page'||p.tooLarge!==false
    || (p.linkState!=='next'&&p.linkState!=='end')) throw Error('incomplete');
  const parents = dense(p.parents,32), files = dense(p.files,PAGE_SIZE), stats=record(p.stats);
  if (!parents || !files || !stats || !integer(stats.additions) || !integer(stats.deletions) || !integer(stats.total)
    || stats.total!==stats.additions+stats.deletions || !Number.isSafeInteger(stats.total)) throw Error('incomplete');
  const parentShas=parents.map(fullSha);
  if (parentShas.some(x=>x===null||x===sha)||new Set(parentShas).size!==parentShas.length) throw Error('incomplete');
  let authorAccount: CommitDiffObservation['authorAccount']=null;
  if (p.authorAccount!==null) {
    const a=record(p.authorAccount);
    if (!a || typeof a.login!=='string' || !LOGIN.test(a.login) || (a.kind!=='User'&&a.kind!=='Bot')) throw Error('incomplete');
    authorAccount={login:a.login,kind:a.kind,attribution:'github-account-association-not-signature'};
  }
  const parsedFiles=files.map((raw):DiffFile=>{
    const f=record(raw);
    if (!f) throw Error('incomplete');
    const path=safePath(f.path), previousPath=f.previousPath===null ? null : safePath(f.previousPath);
    if (!path || (f.previousPath!==null&&!previousPath) || !STATUSES.includes(f.status as FileStatus)
      || ((f.status==='renamed'||f.status==='copied')!==Boolean(previousPath)) || previousPath===path
      || !integer(f.additions)||!integer(f.deletions)||!integer(f.changes)||f.changes!==f.additions+f.deletions||!Number.isSafeInteger(f.changes)) throw Error('incomplete');
    return {path,status:f.status as FileStatus,previousPath,additions:f.additions,deletions:f.deletions,changes:f.changes};
  });
  if ((requestedPage>1&&parsedFiles.length===0)||(p.linkState==='next'&&parsedFiles.length!==PAGE_SIZE)) throw Error('incomplete');
  return {linkState:p.linkState, header:{parentShas:parentShas as string[],authoredAt:timestamp(p.authoredAt),committedAt:timestamp(p.committedAt),authorAccount,stats:{additions:stats.additions,deletions:stats.deletions,total:stats.total}},files:parsedFiles};
}

/** Caller supplies only repository/commit; trusted host adapters supply scope and provider metadata. */
export async function trackCommitDiff(repository: string, exactCommit: string, deps: CommitDiffDeps): Promise<TrackResult> {
  const sha=fullSha(exactCommit);
  if (typeof repository!=='string'||!REPO.test(repository)||repository.split('/').some(x=>x==='.'||x==='..')||!sha) return fail('invalid_request');
  let scope: OwnerDiffScope | null;
  try { scope=await deps.resolveOwnerScope(repository,sha); } catch { return fail('scope_denied'); }
  if (!validScope(scope,repository,sha)) return fail('scope_denied');
  // Retain only the validated host-attested fields; do not persist host account/session objects.
  scope=Object.freeze({repository:scope.repository,repositoryId:scope.repositoryId,visibility:scope.visibility,permission:scope.permission,sourceAuthority:scope.sourceAuthority,commitSha:scope.commitSha,defaultBranch:scope.defaultBranch,initialHeadSha:scope.initialHeadSha.toLowerCase(),finalHeadSha:scope.finalHeadSha.toLowerCase(),ancestry:scope.ancestry});
  const files: DiffFile[]=[];let header:ReturnType<typeof parsePage>['header']|undefined;let ended=false;
  for(let page=1;page<=MAX_PAGES;page++) {
    let raw:unknown;
    try { raw=await deps.readExactCommitPage(scope,sha,page,PAGE_SIZE); } catch { return fail('provider_unavailable'); }
    try {
      const p=parsePage(raw,scope,sha,page);
      if(header&&digest(header)!==digest(p.header))return fail('incomplete_metadata');
      header=p.header;files.push(...p.files);
      if(p.linkState==='end'){ended=true;break;}
    } catch { return fail('incomplete_metadata'); }
  }
  if (!header||!ended||files.length>=MAX_PAGES*PAGE_SIZE||new Set(files.map(f=>f.path)).size!==files.length) return fail('incomplete_metadata');
  files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  const counts={files:files.length,additions:files.reduce((s,f)=>s+f.additions,0),deletions:files.reduce((s,f)=>s+f.deletions,0),changes:files.reduce((s,f)=>s+f.changes,0)};
  if (!Object.values(counts).every(Number.isSafeInteger)||counts.additions!==header.stats.additions||counts.deletions!==header.stats.deletions||counts.changes!==header.stats.total) return fail('incomplete_metadata');
  let finalScope:OwnerDiffScope|null;
  try{finalScope=await deps.resolveOwnerScope(repository,sha);}catch{return fail('scope_denied');}
  if(!validScope(finalScope,repository,sha)||finalScope.repositoryId!==scope.repositoryId||finalScope.sourceAuthority!==scope.sourceAuthority||finalScope.defaultBranch!==scope.defaultBranch||fullSha(finalScope.finalHeadSha)!==scope.finalHeadSha)return fail('incomplete_metadata');
  let observedAt:string;
  try{observedAt=deps.now().toISOString();}catch{return fail('incomplete_metadata');}
  const identity: Pick<CommitDiffObservation, 'contract' | 'repositoryId' | 'sourceAuthority' | 'commitSha'>={contract:CONTRACT,repositoryId:scope.repositoryId,sourceAuthority:scope.sourceAuthority,commitSha:sha};
  const metadata={repository,commitSha:sha,parentShas:header.parentShas,authoredAt:header.authoredAt,committedAt:header.committedAt,authorAccount:header.authorAccount,files,counts};
  const evidenceId=digest(identity),metadataDigest=digest(metadata);
  const observation:CommitDiffObservation={...identity,...metadata,observedDefaultBranch:scope.defaultBranch,observedDefaultBranchHead:scope.finalHeadSha,visibility:'owner-private',observedAt,coverage:'complete-exact-commit-file-metadata',deployment:'not-verified-by-this-observation',evidenceId,metadataDigest,reminder:{kind:'source_change_observed',delivery:'not-sent',ownerOnly:true,key:`commit-diff:${evidenceId}`,evidenceUrl:`https://github.com/${repository}/commit/${sha}`}};
  let result:AppendResult;
  try{result=await deps.appendOnce(observation);}catch{return fail('persistence_unverified');}
  if(!result||!['inserted','duplicate'].includes(result.state)||result.evidenceId!==evidenceId||result.metadataDigest!==metadataDigest)return fail('persistence_unverified');
  return result.state==='inserted'?{state:'inserted',observation,reminderReady:scope.sourceAuthority==='native-github-authenticated'}:{state:'duplicate',evidenceId,metadataDigest,reminderReady:false};
}
