// V8 source-only cryptographic decision receipt; it is not an execution grant.
// Reuse the existing portable JCS encoder without changing relay wire formats.
import { canonicalizeRelayJsonV31 } from '../founder-os-lab/federatedRelayV31.js';

export const DECISION_RECEIPT_CONTRACT = 'juss/security-decision-receipt@v8' as const;
export type DecisionReceiptPayload = Readonly<{
  contract: typeof DECISION_RECEIPT_CONTRACT;
  receiptId: string; tenantId: string; system: string;
  phase: 'authorization' | 'outcome'; decision: 'allow' | 'block';
  reason: string; policyVersion: string; evidenceDigest: string;
  resourceId: string; action: string; issuedAt: string;
  authorizationReceiptId?: string;
}>;
export type SignedDecisionReceipt = Readonly<{
  payload: DecisionReceiptPayload; kid: string; alg: 'Ed25519'; signature: string;
}>;
export type ReceiptKey = Readonly<{
  kid: string; alg: 'Ed25519'; publicKey: CryptoKey;
  validFrom: string; validUntil: string | null; state: 'active' | 'retired' | 'revoked';
}>;
export interface ReceiptKeyRegistry {
  resolve(kid: string): Promise<ReceiptKey | null>;
}
export type ReceiptResult =
  | { ok: true; receipt: SignedDecisionReceipt; executionAuthorized: false }
  | { ok: false; reason: string; executionAuthorized: false };
const fail = (reason: string): ReceiptResult => ({ ok: false, reason, executionAuthorized: false });
const opaque = (x: unknown): x is string =>
  typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(x) &&
  !/^(?:AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{20,})$/.test(x);
const hash = (x: unknown): x is string => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
function iso(x: unknown): number | null {
  if (typeof x !== 'string') return null;
  const n = Date.parse(x);
  return Number.isFinite(n) && new Date(n).toISOString() === x ? n : null;
}
function isRecord(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}
const required = ['contract','receiptId','tenantId','system','phase','decision','reason','policyVersion','evidenceDigest','resourceId','action','issuedAt'] as const;
function validPayload(x: unknown): x is DecisionReceiptPayload {
  if (!isRecord(x)) return false;
  const keys = Object.keys(x);
  if (required.some(k => !Object.hasOwn(x,k)) || keys.some(k => ![...required,'authorizationReceiptId'].includes(k as typeof required[number] | 'authorizationReceiptId'))) return false;
  if (x.contract !== DECISION_RECEIPT_CONTRACT ||
      !['receiptId','tenantId','system','resourceId','action'].every(k => opaque(x[k])) ||
      (x.phase!=='authorization' && x.phase!=='outcome') ||
      (x.decision!=='allow' && x.decision!=='block') || typeof x.reason !== 'string' ||
      !/^[A-Z][A-Z0-9_]{0,63}$/.test(x.reason) ||
      typeof x.policyVersion !== 'string' || !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(x.policyVersion) ||
      !hash(x.evidenceDigest) || iso(x.issuedAt) === null) return false;
  if (x.phase === 'authorization') return !Object.hasOwn(x,'authorizationReceiptId');
  return opaque(x.authorizationReceiptId) && x.authorizationReceiptId !== x.receiptId;
}
function bytes(payload: DecisionReceiptPayload, kid: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode('JUSS-SECURITY-DECISION-RECEIPT-V8\u0000' +
    canonicalizeRelayJsonV31({ payload, kid, alg:'Ed25519' }));
  const out = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  out.set(encoded);
  return out;
}
function b64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function unb64(value: unknown): Uint8Array<ArrayBuffer> | null {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(value)) return null;
  try {
    const decoded = Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')+'=='),c=>c.charCodeAt(0));
    return decoded.length===64 && b64(decoded)===value ? decoded : null;
  } catch { return null; }
}
function usable(key: ReceiptKey, issued: number, now: number): boolean {
  const from=iso(key.validFrom), until=key.validUntil===null?null:iso(key.validUntil);
  return opaque(key.kid) && key.alg==='Ed25519' && key.state!=='revoked' &&
    ['active','retired'].includes(key.state) && from!==null &&
    (key.validUntil===null ? key.state==='active' : until!==null && until>from) &&
    issued>=from && (until===null || issued<until) && issued<=now &&
    key.publicKey?.algorithm?.name==='Ed25519' && key.publicKey.type==='public';
}
export async function signDecisionReceipt(payload: DecisionReceiptPayload, key: ReceiptKey, privateKey: CryptoKey, now: number): Promise<ReceiptResult> {
  try {
    if (!validPayload(payload) || !Number.isFinite(now) || iso(payload.issuedAt)!==now) return fail('RECEIPT_INVALID');
    // Copy validated immutable scalar fields before awaiting crypto.
    const frozen = Object.freeze({...payload});
    if (key.state!=='active' || !usable(key, now, now) || privateKey?.type!=='private' || privateKey.algorithm.name!=='Ed25519') return fail('SIGNING_KEY_INVALID');
    const kid=key.kid, data=bytes(frozen,kid);
    const sign=await crypto.subtle.sign('Ed25519',privateKey,data);
    if (!await crypto.subtle.verify('Ed25519',key.publicKey,sign,data)) return fail('SIGNING_KEY_MISMATCH');
    return {ok:true,receipt:Object.freeze({payload:frozen,kid,alg:'Ed25519',signature:b64(new Uint8Array(sign))}),executionAuthorized:false};
  } catch { return fail('SIGNING_FAILED'); }
}
// Trust expected payload only from the authoritative recorded row, never a caller.
// Exact canonical equality binds tenant, resource, action, phase, evidence and reference.
export async function verifyDecisionReceipt(input: unknown, expected: DecisionReceiptPayload, registry: ReceiptKeyRegistry, now: number): Promise<ReceiptResult> {
  try {
    if (!isRecord(input) || Object.keys(input).sort().join(',')!=='alg,kid,payload,signature' ||
        input.alg!=='Ed25519' || !opaque(input.kid) || !validPayload(input.payload) || !validPayload(expected) ||
        !Number.isFinite(now)) return fail('RECEIPT_INVALID');
    const payload = Object.freeze({...input.payload}), expectedCopy=Object.freeze({...expected});
    if (canonicalizeRelayJsonV31(payload)!==canonicalizeRelayJsonV31(expectedCopy)) return fail('RECEIPT_SCOPE_MISMATCH');
    const signature=unb64(input.signature);
    if (!signature) return fail('SIGNATURE_FORMAT_INVALID');
    const kid=input.kid, key=await registry.resolve(kid);
    const issued=iso(payload.issuedAt);
    if (!key || key.kid!==kid || issued===null || !usable(key,issued,now)) return fail('KEY_UNAVAILABLE_OR_INVALID');
    if (!await crypto.subtle.verify('Ed25519',key.publicKey,signature,bytes(payload,kid))) return fail('SIGNATURE_INVALID');
    return {ok:true,receipt:Object.freeze({payload,kid,alg:'Ed25519',signature:b64(signature)}),executionAuthorized:false};
  } catch { return fail('VERIFICATION_FAILED'); }
}

// Historical linkage requires BOTH authoritative stored rows and valid signatures.
// This checks evidence only; it never invokes an action or changes a store.
export async function verifyLinkedOutcomeReceipt(
  authorization: unknown, outcome: unknown,
  expectedAuthorization: DecisionReceiptPayload, expectedOutcome: DecisionReceiptPayload,
  registry: ReceiptKeyRegistry, now: number
): Promise<ReceiptResult> {
  const a = await verifyDecisionReceipt(authorization, expectedAuthorization, registry, now);
  if (!a.ok) return a;
  const o = await verifyDecisionReceipt(outcome, expectedOutcome, registry, now);
  if (!o.ok) return o;
  const x=a.receipt.payload, y=o.receipt.payload;
  if (x.phase!=='authorization' || x.decision!=='allow' || y.phase!=='outcome' ||
      y.authorizationReceiptId!==x.receiptId || x.tenantId!==y.tenantId ||
      x.system!==y.system || x.resourceId!==y.resourceId || x.action!==y.action ||
      x.policyVersion!==y.policyVersion || Date.parse(y.issuedAt)<Date.parse(x.issuedAt))
    return fail('AUTHORIZATION_OUTCOME_MISMATCH');
  return o;
}
