// Source-only shared policy foundation. Inputs must be derived by trusted
// server adapters, never decoded directly from a request body, headers or UI.
// This evaluates evidence; it does not verify signatures or grant execution.
export const POLICY_VERSION = "6.0.0" as const;
export type VerifiedIdentity =
  | { state: "verified"; subject: string; issuer: string; role: "member" | "operator" | "founder"; expiresAt: number }
  | { state: "missing" | "invalid" | "unavailable" };
export type Entitlement =
  | { state: "verified"; subject: string; issuer: string; product: string; environment: string; expiresAt: number }
  | { state: "missing" | "inactive" | "invalid" | "unavailable" };
export type HumanApproval =
  | { state: "verified"; approverSubject: string; approverIssuer: string; role: "founder" | "operator"; actorSubject: string; actorIssuer: string; action: string; digest: string; environment: string; expiresAt: number; revoked: false }
  | { state: "missing" | "invalid" | "revoked" | "unavailable" };
export type SecurityEvidence =
  | { state: "verified-clear"; secretExposure: false; receiptId: string; digest: string; environment: string; expiresAt: number }
  | { state: "secret-exposed" | "blocked" | "unknown" | "unavailable" };
export type Route = {
  id: string; exposure: "public-read" | "authenticated"; product: string; environment: string;
  requiresPayment: boolean; policyChange: boolean; requiresSecurityProof: boolean; requiredRole: "member" | "operator" | "founder";
  approvalRole: "operator" | "founder";
};
export type AccessContext = {
  route: Route | null; method: string; identity: VerifiedIdentity; entitlement: Entitlement;
  approval: HumanApproval; securityEvidence: SecurityEvidence; action: string; requestDigest: string; now: number;
};
export type Decision = { allowed: boolean; status: number; reason: string; version: typeof POLICY_VERSION; timestamp: string; receipt: string; durable: false; executionAuthorized: false };

const roles = { member: 0, operator: 1, founder: 2 } as const;
const role = (x: unknown): x is keyof typeof roles =>
  typeof x === "string" && Object.hasOwn(roles, x);
const nonempty = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0;
const digest = (x: unknown): x is string => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
const fresh = (expires: unknown, now: number): boolean =>
  typeof expires === "number" && Number.isFinite(expires) && expires > now;
const validTime = (now: unknown): now is number =>
  typeof now === "number" && Number.isFinite(now) && now >= 0 && now <= 8.64e15;

export function evaluate(c: AccessContext, uuid: () => string = () => crypto.randomUUID()): Decision {
  const now = validTime(c?.now) ? c.now : 0;
  const decide = (allowed: boolean, status: number, reason: string): Decision => Object.freeze({
    allowed, status, reason, version: POLICY_VERSION, timestamp: new Date(now).toISOString(),
    receipt: uuid(), durable: false, executionAuthorized: false
  });
  if (!c || !validTime(c.now) || !nonempty(c.method)) return decide(false, 403, "INVALID_CONTEXT");
  const r = c.route;
  if (!r) return decide(false, 404, "UNKNOWN_ROUTE");
  if (!nonempty(r.id) || !nonempty(r.product) || !nonempty(r.environment) ||
      !["public-read","authenticated"].includes(r.exposure) ||
      typeof r.policyChange !== "boolean" || typeof r.requiresPayment !== "boolean" ||
      typeof r.requiresSecurityProof !== "boolean" ||
      !role(r.requiredRole) || !["operator","founder"].includes(r.approvalRole))
    return decide(false, 403, "INVALID_ROUTE_POLICY");
  // Only an upstream trusted verifier can supply findings; a known secret
  // exposure is never cleared by identity, payment, approval or public status.
  const proof = c.securityEvidence;
  if (proof?.state === "secret-exposed" || (proof?.state === "verified-clear" && proof.secretExposure !== false))
    return decide(false, 403, "EXPOSED_SECRET");
  if (proof?.state === "blocked") return decide(false, 403, "SECURITY_BLOCKED");
  if (r.requiresSecurityProof) {
    if (proof?.state === "unavailable") return decide(false, 503, "SECURITY_EVIDENCE_UNAVAILABLE");
    if (proof?.state !== "verified-clear" || proof.secretExposure !== false ||
        !nonempty(proof.receiptId) || !digest(c.requestDigest) || proof.digest !== c.requestDigest ||
        proof.environment !== r.environment || !fresh(proof.expiresAt, now))
      return decide(false, 403, "SECURITY_EVIDENCE_REQUIRED");
  }
  // A route cannot be public while declaring paid, privileged or approval-gated access.
  if (r.exposure === "public-read") {
    if (r.requiresPayment || r.policyChange || r.requiresSecurityProof || r.requiredRole !== "member")
      return decide(false, 403, "CONFLICTING_PUBLIC_POLICY");
    if (c.method !== "GET" && c.method !== "HEAD") return decide(false, 405, "PUBLIC_READ_ONLY");
    return decide(true, 200, "PUBLIC_ACCESS");
  }
  const i = c.identity;
  if (i?.state === "unavailable") return decide(false, 503, "IDENTITY_UNAVAILABLE");
  if (i?.state !== "verified" || !nonempty(i.subject) || !nonempty(i.issuer) ||
      !role(i.role) || !fresh(i.expiresAt, now)) return decide(false, 401, "AUTH_REQUIRED");
  if (roles[i.role] < roles[r.requiredRole]) return decide(false, 403, "ROLE_REQUIRED");

  if (r.requiresPayment) {
    const e = c.entitlement;
    if (e?.state === "unavailable") return decide(false, 503, "ENTITLEMENT_UNAVAILABLE");
    if (e?.state !== "verified" || !fresh(e.expiresAt, now) || e.subject !== i.subject ||
        e.issuer !== i.issuer || e.product !== r.product || e.environment !== r.environment)
      return decide(false, 403, "ENTITLEMENT_REQUIRED");
  }
  if (r.policyChange) {
    const a = c.approval;
    if (a?.state === "unavailable") return decide(false, 503, "APPROVAL_UNAVAILABLE");
    if (!nonempty(c.action) || !digest(c.requestDigest) ||
        a?.state !== "verified" || a.revoked !== false || !fresh(a.expiresAt, now) ||
        !nonempty(a.approverSubject) || !nonempty(a.approverIssuer) ||
        !role(a.role) || roles[a.role] < roles[r.approvalRole] ||
        a.actorSubject !== i.subject || a.actorIssuer !== i.issuer ||
        a.action !== c.action || a.digest !== c.requestDigest || a.environment !== r.environment)
      return decide(false, 403, "APPROVAL_REQUIRED");
  }
  return decide(true, 200, "AUTHORIZED");
}
