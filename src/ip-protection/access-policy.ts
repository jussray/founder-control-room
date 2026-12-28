import { createHash } from 'node:crypto';

// Server-owned records only. These data shapes do not authorize external actions.
export type ManagedGrant = Readonly<{
  id: string; tenantId: string; projectId: string; assetId: string; recipientId: string;
  licenseId: string; artifactDigest: string; authority: 'fcr-mediated' | 'independent-copy';
  state: 'active' | 'suspended' | 'revoked'; version: number; expiresAt: string; pendingEventId?: string;
}>;
export type GlobalAccessControl = Readonly<{
  tenantId: string; mode: 'enabled' | 'disabled'; version: number;
  projects: Readonly<Record<string,Readonly<{mode:'enabled'|'disabled';version:number}>>>;
}>;
export type LicenseWitness = Readonly<{
  id: string; tenantId: string; projectId: string; assetId: string; artifactDigest: string;
  state: 'verified' | 'unknown' | 'withdrawn'; expiresAt: string;
}>;
export type AccessRequest = Readonly<{
  tenantId: string; projectId: string; assetId: string; recipientId: string;
  artifactDigest: string; now: string;
}>;
export type AccessReason = 'eligible' | 'invalid' | 'observe_only' | 'scope_mismatch' |
  'global_disabled' | 'project_disabled' | 'inactive_grant' | 'expired_grant' | 'license_unverified';
export type AccessDecision = Readonly<{ allowed: boolean; reason: AccessReason }>;
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const validId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);
const validDigest = (v: unknown): v is string => typeof v === 'string' && DIGEST.test(v);
const validVersion = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1;
const timestamp = (v: unknown): number => {
  if (typeof v !== 'string') return NaN;
  const t=Date.parse(v);
  return Number.isFinite(t) && new Date(t).toISOString() === v ? t : NaN;
};
const deny = (reason: AccessReason): AccessDecision => ({allowed:false,reason});
function validGrant(g: ManagedGrant | undefined): g is ManagedGrant {
  return !!g && [g.id,g.tenantId,g.projectId,g.assetId,g.recipientId,g.licenseId].every(validId)
    && validDigest(g.artifactDigest) && validVersion(g.version) && ['active','suspended','revoked'].includes(g.state)
    && (g.pendingEventId===undefined||validId(g.pendingEventId)) && ['fcr-mediated','independent-copy'].includes(g.authority) && Number.isFinite(timestamp(g.expiresAt));
}
function validGlobal(c: GlobalAccessControl | undefined): c is GlobalAccessControl {
  return !!c && validId(c.tenantId) && validVersion(c.version) && (c.mode==='enabled'||c.mode==='disabled') && !!c.projects && typeof c.projects==='object' && !Array.isArray(c.projects);
}
function projectControl(c:GlobalAccessControl,projectId:string) {
  const p=Object.hasOwn(c.projects,projectId)?c.projects[projectId]:undefined;
  return p && validVersion(p.version) && (p.mode==='enabled'||p.mode==='disabled') ? p:undefined;
}
function validRequest(r: AccessRequest): boolean {
  return !!r && [r.tenantId,r.projectId,r.assetId,r.recipientId].every(validId) && validDigest(r.artifactDigest) && Number.isFinite(timestamp(r.now));
}
function matchesScope(g:ManagedGrant,c:GlobalAccessControl,r:AccessRequest):boolean {
  return g.tenantId===r.tenantId && c.tenantId===r.tenantId && g.projectId===r.projectId && g.assetId===r.assetId && g.recipientId===r.recipientId && g.artifactDigest===r.artifactDigest;
}
function licenseValid(l:LicenseWitness | undefined,g:ManagedGrant,now:number):boolean {
  return !!l && l.state==='verified' && l.id===g.licenseId && l.tenantId===g.tenantId && l.projectId===g.projectId && l.assetId===g.assetId && l.artifactDigest===g.artifactDigest && timestamp(l.expiresAt)>now;
}
/** Evaluates first-party, mediated access only. The caller must load all records from its trusted store. */
export function evaluateManagedAccess(g:ManagedGrant|undefined,c:GlobalAccessControl|undefined,l:LicenseWitness|undefined,r:AccessRequest):AccessDecision {
  if (!validGrant(g)||!validGlobal(c)||!validRequest(r)) return deny('invalid');
  if (!matchesScope(g,c,r)) return deny('scope_mismatch');
  if (g.authority!=='fcr-mediated') return deny('observe_only');
  if (c.mode!=='enabled') return deny('global_disabled');
  if (projectControl(c,r.projectId)?.mode!=='enabled') return deny('project_disabled');
  if (g.pendingEventId!==undefined||g.state!=='active') return deny('inactive_grant');
  const now=timestamp(r.now);
  if (timestamp(g.expiresAt)<=now) return deny('expired_grant');
  if (!licenseValid(l,g,now)) return deny('license_unverified');
  return {allowed:true,reason:'eligible'};
}
export type GrantControlRequest=AccessRequest&Readonly<{operation:'revoke'|'restore'|'suspend';expectedVersion:number;expectedGlobalVersion:number;expectedProjectVersion:number}>;
export type GrantControlPlan=Readonly<{eligible:true;authorizesExecution:false;action:'ip.grant.revoke'|'ip.grant.restore'|'ip.grant.suspend';expectedVersion:number;expectedGlobalVersion:number;expectedProjectVersion:number;target:ManagedGrant;payloadDigest:string;plannedAt:string}>|Readonly<{eligible:false;authorizesExecution:false;reason:string}>;
const rejectPlan=(reason:string):GrantControlPlan=>({eligible:false,authorizesExecution:false,reason});
const hash=(tuple:readonly unknown[])=>createHash('sha256').update(JSON.stringify(tuple),'utf8').digest('hex');
/** Exact version-bound proposal. No provider write, permission mutation or receipt is inferred. */
export function planManagedControl(g:ManagedGrant|undefined,c:GlobalAccessControl|undefined,l:LicenseWitness|undefined,r:GrantControlRequest):GrantControlPlan {
  if(!validGrant(g)||!validGlobal(c)||!validRequest(r)||!validVersion(r.expectedVersion)||!validVersion(r.expectedGlobalVersion)||!validVersion(r.expectedProjectVersion)||!['revoke','restore','suspend'].includes(r.operation)) return rejectPlan('invalid');
  if(!matchesScope(g,c,r)) return rejectPlan('scope_mismatch');
  if(g.authority!=='fcr-mediated') return rejectPlan('observe_only');
  const project=projectControl(c,r.projectId);
  if(!project||project.version!==r.expectedProjectVersion||g.pendingEventId!==undefined||g.version!==r.expectedVersion||c.version!==r.expectedGlobalVersion||g.version===Number.MAX_SAFE_INTEGER) return rejectPlan('stale_version');
  if(r.operation==='revoke'&&g.state==='revoked') return rejectPlan('already_revoked');
  if(r.operation==='suspend'&&g.state!=='active') return rejectPlan('inactive_grant');
  if(r.operation==='restore') {
    if(g.state==='active') return rejectPlan('already_active');
    if(c.mode!=='enabled') return rejectPlan('global_disabled');
    if(project.mode!=='enabled') return rejectPlan('project_disabled');
    if(timestamp(g.expiresAt)<=timestamp(r.now)||!licenseValid(l,g,timestamp(r.now))) return rejectPlan('license_or_grant_unverified');
  }
  const target:ManagedGrant=Object.freeze({...g,state:r.operation==='revoke'?'revoked':r.operation==='suspend'?'suspended':'active',version:g.version+1});
  const action=r.operation==='revoke'?'ip.grant.revoke':r.operation==='suspend'?'ip.grant.suspend':'ip.grant.restore';
  const payloadDigest=hash(['fcr.ip-grant-control.v1',action,g.id,g.tenantId,g.projectId,g.assetId,g.recipientId,g.licenseId,g.artifactDigest,g.authority,g.state,g.version,g.expiresAt,c.mode,c.version,project.mode,project.version,target.state,target.version]);
  return {eligible:true,authorizesExecution:false,action,expectedVersion:g.version,expectedGlobalVersion:c.version,expectedProjectVersion:project.version,target,payloadDigest,plannedAt:r.now};
}
export type GlobalControlRequest=Readonly<{tenantId:string;operation:'pause'|'resume';expectedVersion:number;now:string}>;
export type GlobalControlPlan = Readonly<{eligible:false;authorizesExecution:false;reason:string}> | Readonly<{eligible:true;authorizesExecution:false;action:'ip.global.pause'|'ip.global.resume';expectedVersion:number;target:GlobalAccessControl;payloadDigest:string;plannedAt:string}>;
/** Resuming the global switch does not restore any individual revoked grant. */
export function planGlobalControl(c:GlobalAccessControl|undefined,r:GlobalControlRequest):GlobalControlPlan {
  if(!validGlobal(c)||!r||!validId(r.tenantId)||!Number.isFinite(timestamp(r.now))||!validVersion(r.expectedVersion)||!['pause','resume'].includes(r.operation))return {eligible:false,authorizesExecution:false,reason:'invalid'} as const;
  if(c.tenantId!==r.tenantId||c.version!==r.expectedVersion||c.version===Number.MAX_SAFE_INTEGER)return {eligible:false,authorizesExecution:false,reason:'scope_or_version_mismatch'} as const;
  const mode=r.operation==='pause'?'disabled':'enabled';
  if(c.mode===mode)return {eligible:false,authorizesExecution:false,reason:'already_in_state'} as const;
  const target=Object.freeze({...c,mode,version:c.version+1});
  return {eligible:true,authorizesExecution:false,action:r.operation==='pause'?'ip.global.pause':'ip.global.resume',expectedVersion:c.version,target,payloadDigest:hash(['fcr.ip-global-control.v1',c.tenantId,c.mode,c.version,target.mode,target.version]),plannedAt:r.now} as const;
}

export type EligibleGrantPlan = Extract<GrantControlPlan,{eligible:true}>;
export type ControlExecutionInput = GrantControlRequest & Readonly<{grantId:string;approvalId:string;reviewId:string}>;
// Construct only from verified server session, account row and private owner
// configuration. Never populate from the action body or a delegated token.
export type FounderContext = Readonly<{
  pinnedUserId:string; userId:string; role:string; channel:string; delegated:boolean;
}>;
function isDirectFounder(f:FounderContext|undefined,tenantId:string):boolean {
  return !!f && validId(f.pinnedUserId) && f.pinnedUserId===tenantId
    && f.userId===f.pinnedUserId && f.role==='platform_owner'
    && f.channel==='interactive' && f.delegated===false;
}
type FounderProof = Readonly<{approvedBy:string; approvalChannel:'interactive'; delegated:false}>;
function directApproval(a:FounderProof,tenantId:string):boolean {
  return a.approvedBy===tenantId && a.approvalChannel==='interactive' && a.delegated===false;
}
export type VerifiedAuthorization = FounderProof & Readonly<{
  id:string; approvalId:string; reviewId:string; tenantId:string; projectId:string; grantId:string;
  action:EligibleGrantPlan['action']; payloadDigest:string; expiresAt:string;
}>;
export type ControlEvent = Readonly<{
  id:string; authorization:VerifiedAuthorization; expectedVersion:number; expectedGlobalVersion:number;
  expectedProjectVersion:number; target:ManagedGrant; phase:'authorization'|'outcome';
}>;
export type ProviderWitness=Readonly<{verified:true;providerRef:string;eventId:string;payloadDigest:string;grantId:string;tenantId:string;projectId:string;assetId:string;recipientId:string;licenseId:string;artifactDigest:string;state:ManagedGrant['state'];version:number;observedAt:string}>;
export interface ManagedControlDependencies {
  readonly founder:FounderContext;
  /** Server-owned clock; caller timestamps are never authority. */
  now():string;
  /** Must load the authorized current record, never caller-supplied grant data. */
  load(input:ControlExecutionInput):Promise<{grant?:ManagedGrant;global?:GlobalAccessControl;license?:LicenseWitness}>;
  /** Verify the founder's exact approved action and persist a signed authorization receipt. */
  authorize(plan:EligibleGrantPlan,input:ControlExecutionInput):Promise<VerifiedAuthorization|undefined>;
  /** One transaction: lock grant + both barriers, revalidate license/approval, consume approval once, append pending event, set pendingEventId. */
  reserve(event:ControlEvent):Promise<boolean>;
  /** Only a registered first-party FCR-mediated provider, with unique idempotency key. */
  apply(event:ControlEvent):Promise<void>;
  /** Independent readback, not the write result. */
  verify(event:ControlEvent):Promise<ProviderWitness|undefined>;
  /** Transactionally recheck both barrier revisions, current license, authorization expiry and pending event. Append signed outcome; unverified stays access-denied. */
  finish(event:ControlEvent,witness:ProviderWitness|undefined):Promise<{receiptId:string;verified:boolean}|undefined>;
}
export type ControlExecutionResult=Readonly<{ok:true;eventId:string;receiptId:string;version:number}>|Readonly<{ok:false;reason:string;eventId?:string}>;
function authMatches(a:VerifiedAuthorization|undefined,p:EligibleGrantPlan,i:ControlExecutionInput):a is VerifiedAuthorization{
  return !!a&&directApproval(a,i.tenantId)&&validId(a.id)&&a.approvalId===i.approvalId&&a.reviewId===i.reviewId&&a.tenantId===i.tenantId&&a.projectId===i.projectId&&a.grantId===i.grantId&&a.grantId===p.target.id&&a.action===p.action&&a.payloadDigest===p.payloadDigest&&timestamp(a.expiresAt)>timestamp(i.now);
}
function witnessMatches(w:ProviderWitness|undefined,e:ControlEvent,startedAt:string,now:string):w is ProviderWitness{
  const g=e.target;return !!w&&w.verified===true&&validId(w.providerRef)&&w.eventId===e.id&&w.payloadDigest===e.authorization.payloadDigest&&w.grantId===g.id&&w.tenantId===g.tenantId&&w.projectId===g.projectId&&w.assetId===g.assetId&&w.recipientId===g.recipientId&&w.licenseId===g.licenseId&&w.artifactDigest===g.artifactDigest&&w.state===g.state&&w.version===g.version&&timestamp(w.observedAt)>=timestamp(startedAt)&&timestamp(w.observedAt)<=timestamp(now)&&timestamp(w.observedAt)>timestamp(now)-60_000;
}
/** Internal executor. No HTTP route or live adapter is registered by this candidate.
 * A pending reservation denies FCR-mediated access (including restore) until exact verified outcome.
 * Provider failure or failed outcome persistence is not success and must be reconciled, never blindly replayed.
 */
export async function executeManagedControl(input:ControlExecutionInput,deps:ManagedControlDependencies):Promise<ControlExecutionResult>{
  let event:ControlEvent|undefined;
  try{
    if(!isDirectFounder(deps.founder,input.tenantId))return {ok:false,reason:'founder_required'};
    if(!validId(input.grantId)||!validId(input.approvalId)||!validId(input.reviewId))return {ok:false,reason:'invalid_authorization'};
    const currentInput=Object.freeze({...input,now:deps.now()});
    if(!Number.isFinite(timestamp(currentInput.now)))return{ok:false,reason:'clock_unavailable'};
    const {grant,global,license}=await deps.load(currentInput);
    if(!grant||grant.id!==input.grantId)return{ok:false,reason:'grant_mismatch'};
    const plan=planManagedControl(grant,global,license,currentInput);
    if(!plan.eligible)return{ok:false,reason:plan.reason};
    if(input.reviewId!==plan.target.licenseId)return{ok:false,reason:'review_mismatch'};
    const authorization=await deps.authorize(Object.freeze(plan),currentInput);
    if(!authMatches(authorization,plan,{...currentInput,now:deps.now()}))return{ok:false,reason:'authorization_unverified'};
    event=Object.freeze({id:authorization.id,authorization:Object.freeze({...authorization}),expectedVersion:plan.expectedVersion,expectedGlobalVersion:plan.expectedGlobalVersion,expectedProjectVersion:plan.expectedProjectVersion,target:plan.target,phase:'authorization'});
    if(await deps.reserve(event)!==true)return{ok:false,reason:'reservation_rejected',eventId:event.id};
    let witness:ProviderWitness|undefined;
    try{const startedAt=deps.now();if(!Number.isFinite(timestamp(startedAt))||timestamp(event.authorization.expiresAt)<=timestamp(startedAt))throw Error('authority_expired');await deps.apply(event);const observed=await deps.verify(event);const observedNow=deps.now();if(witnessMatches(observed,event,startedAt,observedNow)){
      const latest=await deps.load({...currentInput,now:observedNow});const g=latest.grant;const c=latest.global;const p=c&&projectControl(c,event.target.projectId);const finishNow=timestamp(deps.now());
      if(g?.pendingEventId===event.id&&g.id===event.target.id&&g.tenantId===event.target.tenantId&&g.projectId===event.target.projectId&&g.assetId===event.target.assetId&&g.recipientId===event.target.recipientId&&g.licenseId===event.target.licenseId&&g.artifactDigest===event.target.artifactDigest&&g.authority==='fcr-mediated'&&g.version===event.expectedVersion&&c?.tenantId===event.target.tenantId&&c.version===event.expectedGlobalVersion&&p?.version===event.expectedProjectVersion&&Number.isFinite(finishNow)&&timestamp(event.authorization.expiresAt)>finishNow&&(event.target.state!=='active'||(c.mode==='enabled'&&p.mode==='enabled'&&timestamp(g.expiresAt)>finishNow&&licenseValid(latest.license,g,finishNow))))witness=observed;
    }}catch{/* ambiguous provider outcome: remain denied */}
    const result=await deps.finish(event,witness);
    if(!witness||!result||result.verified!==true||!validId(result.receiptId))return{ok:false,reason:'outcome_unverified',eventId:event.id};
    return {ok:true,eventId:event.id,receiptId:result.receiptId,version:event.target.version};
  }catch{return{ok:false,reason:event?'reconciliation_required':'authority_unavailable',...(event?{eventId:event.id}:{})};}
}


export type ProjectControlRequest=Readonly<{tenantId:string;projectId:string;operation:'pause'|'resume';expectedGlobalVersion:number;expectedProjectVersion:number;now:string}>;
export type ProjectControlPlan=Readonly<{eligible:false;authorizesExecution:false;reason:string}>|Readonly<{eligible:true;authorizesExecution:false;action:'ip.project.pause'|'ip.project.resume';expectedGlobalVersion:number;expectedProjectVersion:number;target:Readonly<{tenantId:string;projectId:string;mode:'enabled'|'disabled';version:number}>;payloadDigest:string;plannedAt:string}>;
/** Project-specific control-room intent. Other projects and portfolio state remain unchanged. */
export function planProjectControl(c:GlobalAccessControl|undefined,r:ProjectControlRequest):ProjectControlPlan{
  if(!validGlobal(c)||!r||!validId(r.tenantId)||!validId(r.projectId)||!Number.isFinite(timestamp(r.now))||!validVersion(r.expectedGlobalVersion)||!validVersion(r.expectedProjectVersion)||!['pause','resume'].includes(r.operation))return{eligible:false,authorizesExecution:false,reason:'invalid'} as const;
  const p=projectControl(c,r.projectId);
  if(c.tenantId!==r.tenantId||c.version!==r.expectedGlobalVersion||!p||p.version!==r.expectedProjectVersion||p.version===Number.MAX_SAFE_INTEGER)return{eligible:false,authorizesExecution:false,reason:'scope_or_version_mismatch'} as const;
  if(r.operation==='resume'&&c.mode!=='enabled')return{eligible:false,authorizesExecution:false,reason:'global_disabled'} as const;
  const mode=r.operation==='pause'?'disabled':'enabled';
  if(p.mode===mode)return{eligible:false,authorizesExecution:false,reason:'already_in_state'} as const;
  const target=Object.freeze({tenantId:c.tenantId,projectId:r.projectId,mode,version:p.version+1});
  return{eligible:true,authorizesExecution:false,action:r.operation==='pause'?'ip.project.pause':'ip.project.resume',expectedGlobalVersion:c.version,expectedProjectVersion:p.version,target,payloadDigest:hash(['fcr.ip-project-control.v1',c.tenantId,r.projectId,c.mode,c.version,p.mode,p.version,target.mode,target.version]),plannedAt:r.now} as const;
}

type BarrierInput = (GlobalControlRequest & {scope:'global'} | ProjectControlRequest & {scope:'project'})
  & Readonly<{approvalId:string}>;
type BarrierPlan = Extract<GlobalControlPlan | ProjectControlPlan,{eligible:true}>;
type BarrierReceipt = FounderProof & Readonly<{
  id:string; approvalId:string; tenantId:string; action:BarrierPlan['action'];
  payloadDigest:string; expiresAt:string;
}>;
export interface BarrierDependencies {
  readonly founder:FounderContext;
  now():string;
  load(tenantId:string):Promise<GlobalAccessControl|undefined>;
  /** Verify signed founder approval against the exact plan and persist authorization. */
  authorize(plan:BarrierPlan,approvalId:string):Promise<BarrierReceipt|undefined>;
  /** Atomically check revisions and expiry, consume approval once, change only
   * the selected mode/version and append the outcome. Return its receipt ID. */
  commit(plan:BarrierPlan,receipt:BarrierReceipt):Promise<string|undefined>;
}

/** Local FCR barriers only. No claim of third-party provider enforcement. */
export async function executeBarrierControl(input:BarrierInput,deps:BarrierDependencies):Promise<ControlExecutionResult>{
  try {
    const request=Object.freeze({...input,now:deps.now()});
    const {tenantId,approvalId,scope}=request;
    if(!isDirectFounder(deps.founder,tenantId))return {ok:false,reason:'founder_required'};
    if(!validId(approvalId)||!['global','project'].includes(scope)
      ||(scope==='global' && 'projectId' in request))return {ok:false,reason:'invalid_scope'};
    const current=await deps.load(tenantId);
    const plan=request.scope==='global'?planGlobalControl(current,request):planProjectControl(current,request);
    if(!plan.eligible)return {ok:false,reason:plan.reason};
    Object.freeze(plan);
    const auth=await deps.authorize(plan,approvalId);
    if(!auth||!directApproval(auth,tenantId)||!validId(auth.id)||auth.approvalId!==approvalId
      ||auth.tenantId!==tenantId||auth.action!==plan.action||auth.payloadDigest!==plan.payloadDigest
      ||!(timestamp(auth.expiresAt)>timestamp(deps.now())))return {ok:false,reason:'authorization_unverified'};
    const receiptId=await deps.commit(plan,Object.freeze({...auth}));
    if(!validId(receiptId))return {ok:false,reason:'commit_unverified',eventId:auth.id};
    const observed=await deps.load(tenantId);
    if(!validGlobal(observed)||observed.tenantId!==tenantId)return {ok:false,reason:'readback_unverified',eventId:auth.id};
    const record='projectId' in plan.target?projectControl(observed,plan.target.projectId):observed;
    if(record?.mode!==plan.target.mode||record.version!==plan.target.version
      ||('expectedGlobalVersion' in plan && observed.version!==plan.expectedGlobalVersion))
      return {ok:false,reason:'readback_unverified',eventId:auth.id};
    return {ok:true,eventId:auth.id,receiptId,version:record.version};
  } catch {
    return {ok:false,reason:'control_unverified'};
  }
}
