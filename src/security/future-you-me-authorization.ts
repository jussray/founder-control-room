// Source-only orchestration contract. No store, key, route or executor is bound here.
import { canonicalizeRelayJsonV31 } from '../founder-os-lab/federatedRelayV31.js';
import { evaluate, type AccessContext, type Decision, type HumanApproval } from './future-you-me.js';
import { DECISION_RECEIPT_CONTRACT, verifyDecisionReceipt, type DecisionReceiptPayload,
  type SignedDecisionReceipt, type ReceiptKeyRegistry, type ReceiptResult } from './future-you-me-receipt.js';

type Approval = Extract<HumanApproval, {state:'verified'}> & Readonly<{
  approvalId: string; nonce: string; approvedAt: number;
}>;
export type AtomicClaim = Readonly<{
  approvalId: string; nonce: string; approvedAt: number; expiresAt: number;
  tenantId: string; resourceId: string; action: string; digest: string;
  actorSubject: string; actorIssuer: string; approverSubject: string; approverIssuer: string; role: string; environment: string;
}>;
// A real adapter must use the existing authority store's atomic, current-scope
// claim and receipt persistence boundary; false/throw NEVER means recorded.
// It must revalidate approval scope, expiration and revocation in that operation.
// This interface is not evidence that a provider implements the transaction.
export interface AuthorizationStore {
  commitAuthorization(input: Readonly<{receipt: SignedDecisionReceipt; claim: AtomicClaim | null}>):
    Promise<'stored'|'replay'|'rejected'>;
  readAuthorization(receiptId: string): Promise<unknown>;
}
export interface AuthorizationDeps {
  now(): number;
  verifyApproval(ctx: AccessContext): Promise<Approval | null>;
  sign(payload: DecisionReceiptPayload): Promise<ReceiptResult>;
  registry: ReceiptKeyRegistry;
  store: AuthorizationStore;
}
export type AuthorizationResult =
  | { decision: Decision; authorizationRecorded: false; executionAuthorized: false }
  | { decision: Decision; authorizationRecorded: true; authorizationReceiptId: string; executionAuthorized: false };
const notRecorded = (decision: Decision): AuthorizationResult => ({
  decision, authorizationRecorded: false, executionAuthorized: false
});
const deny = (decision: Decision, status: number, reason: string): AuthorizationResult =>
  notRecorded(Object.freeze({...decision, allowed:false,status,reason}));
const opaque=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(x);
function asClaim(a: Approval, now: number): AtomicClaim | null {
  if (!opaque(a.approvalId) || !opaque(a.nonce) || !Number.isFinite(a.approvedAt) ||
      a.approvedAt<0 || a.approvedAt>now || !Number.isFinite(a.expiresAt) || a.expiresAt<=now)
    return null;
  return Object.freeze({approvalId:a.approvalId,nonce:a.nonce,approvedAt:a.approvedAt,expiresAt:a.expiresAt,
    tenantId:a.tenantId,resourceId:a.resourceId,action:a.action,digest:a.digest,actorSubject:a.actorSubject,
    actorIssuer:a.actorIssuer,approverSubject:a.approverSubject,approverIssuer:a.approverIssuer,role:a.role,environment:a.environment});
}
async function evidenceHash(ctx: AccessContext, claim: AtomicClaim | null): Promise<string> {
  // Only a canonical, typed projection, never the caller's request/body/credentials.
  const evidence = {route:ctx.route,routeEvidence:ctx.routeEvidence,resource:ctx.resource,
    identity:ctx.identity,entitlement:ctx.entitlement,securityEvidence:ctx.securityEvidence,
    action:ctx.action,requestDigest:ctx.requestDigest,approvalId:claim?.approvalId??null};
  // A schema-controlled projection is constructed below; unknown fields do
  // not become receipt fields, even if a server adapter supplied extra data.
  const route = evidence.route!;
  const identity = evidence.identity;
  const entitlement = evidence.entitlement;
  const security = evidence.securityEvidence;
  const resource = evidence.resource;
  const canonical = canonicalizeRelayJsonV31({
    route:{id:route.id,configDigest:route.configDigest,exposure:route.exposure,product:route.product,environment:route.environment,
      requiresPayment:route.requiresPayment,policyChange:route.policyChange,requiresSecurityProof:route.requiresSecurityProof},
    method:ctx.method,requestDigest:ctx.requestDigest,
    routeProof:ctx.routeEvidence.state==='verified'?{configDigest:ctx.routeEvidence.configDigest,verifiedAt:ctx.routeEvidence.verifiedAt,expiresAt:ctx.routeEvidence.expiresAt}:{state:ctx.routeEvidence.state},
    resource:resource.state==='verified'?{tenantId:resource.tenantId,resourceTenantId:resource.resourceTenantId,resourceId:resource.resourceId,expiresAt:resource.expiresAt}: {state:resource.state},
    identity:identity.state==='verified'?{tenantId:identity.tenantId,subject:identity.subject,issuer:identity.issuer,role:identity.role,expiresAt:identity.expiresAt}: {state:identity.state},
    entitlement:entitlement.state==='verified'?{tenantId:entitlement.tenantId,subject:entitlement.subject,issuer:entitlement.issuer,product:entitlement.product,environment:entitlement.environment,expiresAt:entitlement.expiresAt}: {state:entitlement.state},
    security:security.state==='verified-clear'?{receiptId:security.receiptId,digest:security.digest,tenantId:security.tenantId,resourceId:security.resourceId,expiresAt:security.expiresAt}:{state:security.state},
    approval:claim?{approvalId:claim.approvalId,tenantId:claim.tenantId,resourceId:claim.resourceId,action:claim.action,digest:claim.digest,actorSubject:claim.actorSubject,actorIssuer:claim.actorIssuer,approverSubject:claim.approverSubject,approverIssuer:claim.approverIssuer,role:claim.role,environment:claim.environment,approvedAt:claim.approvedAt,expiresAt:claim.expiresAt}:null,action:evidence.action
  });
  const encoded=new TextEncoder().encode(canonical);
  const bytes=new Uint8Array(new ArrayBuffer(encoded.byteLength));bytes.set(encoded);
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
}

export async function authorize(input: AccessContext, system: string, deps: AuthorizationDeps): Promise<AuthorizationResult> {
  // Reset caller-provided approval; only a trusted verifier may supply it.
  // Copy before the first await so lookup cannot mutate the authorized context.
  const clock = (): number => { try { return deps.now(); } catch { return NaN; } };
  let ctx: AccessContext;
  try { ctx=structuredClone(input); if (!ctx || typeof ctx!=='object' || Array.isArray(ctx)) return notRecorded(evaluate(ctx)); }
  catch { return notRecorded(evaluate(null as unknown as AccessContext)); }
  ctx={...ctx,now:clock(),approval:{state:'missing'}};
  const pre=evaluate(ctx);
  if (!pre.allowed && (pre.reason!=='APPROVAL_REQUIRED' || !ctx.route?.policyChange))
    return notRecorded(pre);
  let claim: AtomicClaim | null=null;
  if (ctx.route?.policyChange) {
    let a: Approval | null;
    try { a=await deps.verifyApproval(structuredClone(ctx)); }
    catch { return deny(pre,503,'APPROVAL_UNAVAILABLE'); }
    if (!a || a.state!=='verified') return deny(pre,403,'APPROVAL_REQUIRED');
    // Re-read the trusted clock after lookup. Base evaluation validates
    // role, actor, issuer, tenant, resource, action, digest, expiry and revocation.
    const verified=structuredClone(a);
    ctx={...ctx,now:clock(),approval:verified};
    const full=evaluate(ctx);
    if (!full.allowed) return notRecorded(full);
    claim=asClaim(verified,ctx.now);
    if (!claim) return deny(full,403,'APPROVAL_REQUIRED');
  }
  // The non-policy path also re-evaluates against the current trusted clock.
  ctx={...ctx,now:clock()};
  const decision=evaluate(ctx);
  if (!decision.allowed) return notRecorded(decision);
  if (!opaque(system)) return deny(decision,403,'INVALID_SYSTEM');
  // Policy changes can reach persistence only after ALL eligibility checks.
  if (ctx.route?.policyChange && (!claim || claim.expiresAt<=ctx.now)) return deny(decision,403,'APPROVAL_REQUIRED');
  const r=ctx.resource;
  const tenantId=r.state==='verified'?r.tenantId:'public-global';
  const resourceId=r.state==='verified'?r.resourceId:ctx.route!.id;
  const action=ctx.route!.exposure==='public-read'?'public.read':ctx.action;
  try {
    const payload: DecisionReceiptPayload=Object.freeze({
      contract:DECISION_RECEIPT_CONTRACT,receiptId:decision.receipt,tenantId,system,
      phase:'authorization',decision:'allow',reason:decision.reason,policyVersion:decision.version,
      evidenceDigest:await evidenceHash(ctx,claim),resourceId,action,issuedAt:decision.timestamp
    });
    if (claim && claim.expiresAt<=clock()) return deny(decision,403,'APPROVAL_REQUIRED');
    const signed=await deps.sign(payload);
    if (!signed.ok) return deny(decision,503,'RECEIPT_SIGNING_FAILED');
    const verified=await verifyDecisionReceipt(signed.receipt,payload,deps.registry,clock());
    if (!verified.ok) return deny(decision,503,'RECEIPT_VERIFICATION_FAILED');
    if (claim && claim.expiresAt<=clock()) return deny(decision,403,'APPROVAL_REQUIRED');
    const currentEligibility=evaluate({...ctx,now:clock()});
    if (!currentEligibility.allowed) return notRecorded(currentEligibility);
    // Only a single atomic provider operation may claim the nonce and
    // persist this receipt; no SELECT-then-INSERT or separate nonce write.
    const result=await deps.store.commitAuthorization(Object.freeze({receipt:verified.receipt,claim}));
    if (result==='replay') return deny(decision,403,'APPROVAL_REPLAY');
    if (result!=='stored') return deny(decision,503,'AUTHORIZATION_PERSISTENCE_FAILED');
    const stored=await deps.store.readAuthorization(payload.receiptId);
    const readback=await verifyDecisionReceipt(stored,payload,deps.registry,clock());
    if (!readback.ok) return deny(decision,503,'AUTHORIZATION_PERSISTENCE_FAILED');
    return {decision,authorizationRecorded:true,authorizationReceiptId:payload.receiptId,executionAuthorized:false};
  } catch { return deny(decision,503,'AUTHORIZATION_PERSISTENCE_FAILED'); }
}
