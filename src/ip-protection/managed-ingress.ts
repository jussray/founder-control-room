import { evaluateManagedAccess, evaluateSelectiveExecutionHold, type SelectiveExecutionInput, type ManagedGrant, type GlobalAccessControl, type LicenseWitness, type AccessDecision } from './access-policy.js';

export type IngressScope = Readonly<{ tenantId: string; projectId: string; assetId: string; artifactDigest: string; audience: string; product: string; environment: string }>;
export type VerifiedCredential = Readonly<IngressScope & { verified: true; recipientId: string; grantId: string; credentialId: string; expiresAt: string }>;
export type CredentialWitness = Readonly<VerifiedCredential & { active: true }>;
export type IngressSnapshot = Readonly<{ grant: ManagedGrant; global: GlobalAccessControl; license: LicenseWitness; credential: CredentialWitness; selective: Readonly<Pick<SelectiveExecutionInput,'identity'|'resource'|'entitlement'|'hold'>> }>;
export interface ManagedIngressDependencies {
  /** Trusted host verifies opaque credentials (signature, issuer, audience, expiration, revocation) and resolves grant assignment server-side. */
  resolveCredential(opaque: unknown, signal: AbortSignal): Promise<VerifiedCredential | undefined>;
  /** One uncached, authoritative, consistent read includes current credential revocation, grant, barriers, license, identity, resource, entitlement and explicit verified/not-configured hold state. Never a supplied snapshot. */
  readFreshSnapshot(principal: VerifiedCredential, signal: AbortSignal): Promise<IngressSnapshot | undefined>;
  now(): string;
}
export type IngressDecision = (AccessDecision & Readonly<{selectiveReceipt?:string}>) | Readonly<{allowed:false;reason:'selective_execution_denied';selectiveReceipt:string}> | Readonly<{ allowed: false; reason: 'credential_unverified' | 'credential_expired' | 'credential_scope_mismatch' | 'policy_unavailable' }>;
const validId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(v);
const validDigest = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
function epoch(v: unknown): number {
  if (typeof v !== 'string') return NaN;
  const n=Date.parse(v);
  return Number.isFinite(n) && new Date(n).toISOString()===v ? n : NaN;
}
function validScope(s: IngressScope): boolean {
  return !!s && [s.tenantId,s.projectId,s.assetId,s.audience,s.product,s.environment].every(validId) && validDigest(s.artifactDigest);
}
/** Internal, request-time gate ONLY. Scope comes from the trusted host route and registry, not the client.
 * Public routes, founder recovery/audit, and unrelated local/product authority use their own gates.
 * Call again immediately before a sensitive commit. This decision is not a reusable lease and does
 * not cancel already-running operations or atomically fence side effects. Do not mount until
 * the trusted host's credential resolver and consistent-policy read have independent proof.
 */
export async function checkManagedIngress(opaque: unknown, scope: IngressScope, deps: ManagedIngressDependencies): Promise<IngressDecision> {
  const controller=new AbortController();
  const deadline=performance.now()+1000;
  const late=()=>performance.now()>=deadline || controller.signal.aborted;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deny=(reason: 'credential_unverified' | 'credential_expired' | 'credential_scope_mismatch' | 'policy_unavailable'): IngressDecision=>({allowed:false,reason});
  try {
    if (!validScope(scope)) return deny('credential_scope_mismatch');
    const route = Object.freeze({...scope});
    // One bounded request, including both trusted reads; no retries, no allow cache.
    const work=async (): Promise<IngressDecision>=>{
      if(late())return deny('policy_unavailable');
      const credential=await deps.resolveCredential(opaque,controller.signal);
      const p=credential && Object.freeze({...credential});
      if(late())return deny('policy_unavailable');
      if(!p || p.verified!==true || !validScope(p) || !validId(p.recipientId) || !validId(p.grantId) || !validId(p.credentialId))return deny('credential_unverified');
      if (p.tenantId!==route.tenantId || p.projectId!==route.projectId || p.assetId!==route.assetId || p.audience!==route.audience || p.product!==route.product || p.environment!==route.environment || p.artifactDigest!==route.artifactDigest)return deny('credential_scope_mismatch');
      const before=epoch(deps.now());
      if(!Number.isFinite(before))return deny('policy_unavailable');
      if(!(epoch(p.expiresAt)>before))return deny('credential_expired');
      const s=await deps.readFreshSnapshot(p,controller.signal);
      if(late() || !s || !s.grant || s.grant.id!==p.grantId)return deny('policy_unavailable');
      const c=s.credential;
      if (!c || c.verified!==true || c.active!==true || !validScope(c) || c.credentialId!==p.credentialId || c.grantId!==p.grantId || c.recipientId!==p.recipientId || c.tenantId!==p.tenantId || c.projectId!==p.projectId || c.assetId!==p.assetId || c.audience!==p.audience || c.product!==p.product || c.environment!==p.environment || c.artifactDigest!==p.artifactDigest || c.expiresAt!==p.expiresAt)return deny('credential_unverified');
      const now=deps.now(), at=epoch(now);
      if(!Number.isFinite(at) || at<before)return deny('policy_unavailable');
      if(!(epoch(p.expiresAt)>at))return deny('credential_expired');
      if(late())return deny('policy_unavailable');
      const request={tenantId:route.tenantId,projectId:route.projectId,assetId:route.assetId,artifactDigest:route.artifactDigest,recipientId:p.recipientId,now};
      const decision=evaluateManagedAccess(s.grant,s.global,s.license,request);
      // The selective gate supplements, never replaces the existing managed decision.
      if(late())return deny('policy_unavailable');
      if(!decision.allowed)return decision;
      if(!s.selective||!s.selective.hold)return deny('policy_unavailable');
      const extra=evaluateSelectiveExecutionHold({...s.selective,request,product:route.product,environment:route.environment,grant:s.grant,global:s.global,license:s.license});
      if(late())return deny('policy_unavailable');
      if(extra.restriction==='deny')return {allowed:false,reason:'selective_execution_denied',selectiveReceipt:extra.receipt};
      return {...decision,selectiveReceipt:extra.receipt};
    };
    const decision=await Promise.race([Promise.resolve().then(work),new Promise<IngressDecision>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(deny('policy_unavailable'));},1000);})]);
    return late()?deny('policy_unavailable'):decision;
  } catch {return deny('policy_unavailable');}
  finally { if(timer!==undefined)clearTimeout(timer);controller.abort(); }
}
