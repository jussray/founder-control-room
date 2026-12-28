/**
 * UNMOUNTED server-only adapter for the CE engineering authority wire contract.
 * Neither the FCR public receipt surface nor model/task input can issue grants.
 * No production store or authority is implied by loading this module.
 */
export const ENGINEERING_OWNER_LOGIN = 'jussray' as const;
export const ENGINEERING_OWNER_ID = 286642846 as const;
export const ENGINEERING_PURPOSE = 'jussco_engineering' as const;
export const ENGINEERING_GRANT_MAX_MS = 60_000;
const INSTALLATION_MAX_AGE_MS = 120_000;
const actions = ['diagnose_and_repair', 'collect_test_evidence', 'request_review'] as const;
const SHA = /^[a-f0-9]{40}$/;
const REPO = /^jussray\/[a-z0-9_.-]{1,100}$/;
const CAP = /^[A-Za-z0-9_.:-]{8,128}$/;
const REQUEST = /^[a-f0-9]{32}$/;
const DECISION = /^engdec:[a-f0-9]{64}$/;
const RECEIPT = /^eng:[a-f0-9]{64}$/;
const SUBJECT = /^founder:[a-f0-9]{64}$/;

type EngineeringAction = typeof actions[number];
export type EngineeringGrantTarget = Readonly<{
  owner_login: typeof ENGINEERING_OWNER_LOGIN;
  owner_id: typeof ENGINEERING_OWNER_ID;
  repository: string;
  repository_id: number;
  head_sha: string;
  action: EngineeringAction;
  purpose: typeof ENGINEERING_PURPOSE;
  capability_id: string;
}>;
export type EngineeringGrantScope = Readonly<EngineeringGrantTarget & { request_id: string }>;
export type EngineeringInstallationWitness = Readonly<{
  target: EngineeringGrantTarget;
  installed: true;
  authorized: true;
  observed_at_ms: number;
}>;
export type EngineeringIssuedGrant = Readonly<{
  target: EngineeringGrantTarget;
  decision_ref: string;
  receipt_id: string;
  subject: string;
  issued_at_ms: number;
  expires_at_ms: number;
  revoked: false;
  status: 'issued';
}>;
export type EngineeringConsumedGrant = Readonly<{
  scope: EngineeringGrantScope;
  receipt_id: string;
  subject: string;
  issued_at_ms: number;
  expires_at_ms: number;
  revoked: false;
  status: 'consumed';
}>;

/**
 * Implement only in the trusted server composition root, never from a request,
 * plugin response, browser approval packet, or model. No existing mounted
 * implementation is established. All mutations must be durable atomic CAS:
 * - issue verifies an actual fresh, explicit requireInteractiveFounder decision
 *   bound to this exact target, and atomically creates one immutable grant;
 * - consume checks the exact row, same decision/owner/target, revocation and
 *   expiry using store time, rejects ambiguity, claims once, binds request_id,
 *   persists a non-authorizing receipt before returning success.
 * The installed-scope probe must use the trusted owner-controlled GitHub
 * installation and exact current repository/head/capability, not task claims.
 */
export interface EngineeringGrantHost {
  readCurrentInstallation(target: EngineeringGrantTarget): Promise<unknown>;
  issueFromInteractiveFounderDecision(input: Readonly<{
    target: EngineeringGrantTarget;
    decision_ref: string;
    installation: EngineeringInstallationWitness;
    max_ttl_ms: typeof ENGINEERING_GRANT_MAX_MS;
  }>): Promise<unknown>;
  consumeExactOneShot(input: Readonly<{
    scope: EngineeringGrantScope;
    installation: EngineeringInstallationWitness;
  }>): Promise<unknown>;
}

export class EngineeringGrantDenied extends Error {
  readonly code: 'engineering_host_unmounted' | 'engineering_scope_denied' |
    'engineering_installation_unverified' | 'engineering_decision_unverified' |
    'engineering_authority_unavailable' | 'engineering_grant_invalid';
  constructor(code: EngineeringGrantDenied['code']) {
    super(code); this.name = 'EngineeringGrantDenied'; this.code = code;
  }
}

const keys = ['owner_login','owner_id','repository','repository_id','head_sha','action','purpose','capability_id'] as const;
const scopeKeys = [...keys, 'request_id'] as const;
function exact(value: unknown, allowed: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const own = Reflect.ownKeys(descriptors);
  if (own.length !== allowed.length || own.some(k => typeof k !== 'string' || !allowed.includes(k))) return null;
  const copy: Record<string, unknown> = Object.create(null);
  for (const name of allowed) {
    const d = descriptors[name];
    if (!d || !Object.hasOwn(d,'value') || !d.enumerable) return null;
    copy[name] = d.value;
  }
  return copy;
}
const matches = (re: RegExp, v: unknown): v is string => typeof v === 'string' && re.test(v);
const positiveInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
function parseTarget(value: unknown): EngineeringGrantTarget | null {
  const v = exact(value,keys);
  if (!v || v.owner_login !== ENGINEERING_OWNER_LOGIN || v.owner_id !== ENGINEERING_OWNER_ID ||
      v.purpose !== ENGINEERING_PURPOSE || !matches(REPO,v.repository) ||
      ['.','..','jbh-private'].includes(v.repository.split('/')[1]!) ||
      !positiveInt(v.repository_id) || !matches(SHA,v.head_sha) ||
      !actions.includes(v.action as EngineeringAction) || !matches(CAP,v.capability_id)) return null;
  return Object.freeze({owner_login: ENGINEERING_OWNER_LOGIN,owner_id:ENGINEERING_OWNER_ID,
    repository:v.repository,repository_id:v.repository_id,head_sha:v.head_sha,
    action:v.action as EngineeringAction,purpose:ENGINEERING_PURPOSE,capability_id:v.capability_id});
}
function targetOf(scope: EngineeringGrantScope): EngineeringGrantTarget {
  const {request_id: _requestId,...target} = scope;
  return Object.freeze(target);
}
function parseScope(value: unknown): EngineeringGrantScope | null {
  const v = exact(value,scopeKeys);
  if (!v || !matches(REQUEST,v.request_id)) return null;
  const {request_id,...inputTarget} = v;
  const target = parseTarget(inputTarget);
  return target ? Object.freeze({...target,request_id:request_id as string}) : null;
}
function sameTarget(left: EngineeringGrantTarget, right: EngineeringGrantTarget): boolean {
  return keys.every(k => left[k] === right[k]);
}
function freshTime(observed: unknown, now: number): observed is number {
  return typeof observed === 'number' && Number.isSafeInteger(observed) && observed > 0 &&
    observed <= now && now - observed <= INSTALLATION_MAX_AGE_MS;
}
function grantTime(issued: unknown, expiry: unknown, now: number): boolean {
  return positiveInt(issued) && positiveInt(expiry) && issued <= now && now < expiry &&
    expiry-issued > 0 && expiry-issued <= ENGINEERING_GRANT_MAX_MS;
}
function installation(value: unknown,target:EngineeringGrantTarget,now:number): EngineeringInstallationWitness | null {
  const v=exact(value,['target','installed','authorized','observed_at_ms']);
  if (!v || v.installed!==true || v.authorized!==true || !freshTime(v.observed_at_ms,now)) return null;
  const reported=parseTarget(v.target);
  return reported && sameTarget(reported,target) ? Object.freeze({target,installed:true,authorized:true,observed_at_ms:v.observed_at_ms}) : null;
}
function grantFields(value: Record<string,unknown>, now: number) {
  if (!matches(RECEIPT,value.receipt_id) || !matches(SUBJECT,value.subject) || value.revoked!==false ||
      !grantTime(value.issued_at_ms,value.expires_at_ms,now)) return null;
  return {receipt_id:value.receipt_id,subject:value.subject,issued_at_ms:value.issued_at_ms as number,
    expires_at_ms:value.expires_at_ms as number,revoked:false as const};
}

export function createEngineeringGrantHostAdapter(host?: EngineeringGrantHost, now = Date.now) {
  const read=typeof host?.readCurrentInstallation==='function' ? host.readCurrentInstallation.bind(host) : null;
  const issue=typeof host?.issueFromInteractiveFounderDecision==='function' ? host.issueFromInteractiveFounderDecision.bind(host) : null;
  const consume=typeof host?.consumeExactOneShot==='function' ? host.consumeExactOneShot.bind(host) : null;
  const mounted=Boolean(read && issue && consume);
  const requireHost=()=>{if(!mounted)throw new EngineeringGrantDenied('engineering_host_unmounted');};
  const hostCall=async(fn:()=>Promise<unknown>)=>{try{return await fn();}catch{throw new EngineeringGrantDenied('engineering_authority_unavailable');}};
  const witness=async(target:EngineeringGrantTarget)=>{
    const observed=installation(await hostCall(()=>read!(target)),target,now());
    if(!observed)throw new EngineeringGrantDenied('engineering_installation_unverified');
    return observed;
  };
  return Object.freeze({
    // Host-only decision reference; the actual authenticated founder decision
    // is resolved/consumed by the trusted store, never asserted by the caller.
    async issueFromDecision(input:unknown,decisionRef:unknown): Promise<Readonly<EngineeringIssuedGrant & {execution_authorized:false}>> {
      requireHost();const target=parseTarget(input);
      if(!target)throw new EngineeringGrantDenied('engineering_scope_denied');
      if(!matches(DECISION,decisionRef))throw new EngineeringGrantDenied('engineering_decision_unverified');
      const observed=await witness(target);
      const result=await hostCall(()=>issue!(Object.freeze({target,decision_ref:decisionRef,installation:observed,max_ttl_ms:ENGINEERING_GRANT_MAX_MS})));
      const current=now();const value=exact(result,['target','decision_ref','receipt_id','subject','issued_at_ms','expires_at_ms','revoked','status']);
      const reported=value && parseTarget(value.target);const fields=value && grantFields(value,current);
      if(!value || !fields || !reported || !sameTarget(reported,target) || value.decision_ref!==decisionRef || value.status!=='issued' ||
         !freshTime(observed.observed_at_ms,current))throw new EngineeringGrantDenied('engineering_grant_invalid');
      return Object.freeze({target,decision_ref:decisionRef,...fields,status:'issued' as const,execution_authorized:false as const});
    },
    // CE R5 wire-compatible consume response. No execution before this; caller
    // must still verify the effect boundary and use its bound adapter only.
    async consume(input:unknown): Promise<EngineeringConsumedGrant> {
      requireHost();const scope=parseScope(input);
      if(!scope)throw new EngineeringGrantDenied('engineering_scope_denied');
      const target=targetOf(scope);const observed=await witness(target);
      const result=await hostCall(()=>consume!(Object.freeze({scope,installation:observed})));
      const current=now();const value=exact(result,['scope','receipt_id','subject','issued_at_ms','expires_at_ms','revoked','status']);
      const reported=value && parseScope(value.scope);const fields=value && grantFields(value,current);
      if(!value || !fields || !reported || !sameTarget(reported,scope) || reported.request_id!==scope.request_id || value.status!=='consumed' ||
         !freshTime(observed.observed_at_ms,current))throw new EngineeringGrantDenied('engineering_grant_invalid');
      return Object.freeze({scope,...fields,status:'consumed' as const});
    },
  });
}
