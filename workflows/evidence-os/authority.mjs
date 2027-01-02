// Portable structural gate for cross-agent authority receipts.
// This evaluator never executes an action and never authenticates provider receipts.
const READ_ONLY_ACTIONS = new Set([
  'build', 'review', 'test', 'verify', 'audit-project-email',
  'inspect', 'read', 'search', 'summarize', 'plan',
  'verify-service-delivery', 'audit-service-fulfillment', 'check-service-status',
  'verify-entitlement-delivery'
]);
const MONEY_MOVEMENT_ACTIONS = new Set([
  'collect', 'collect-payment', 'request-payment', 'charge', 'debit', 'transfer', 'withdraw',
  'spend', 'purchase', 'payment-create', 'create-payment', 'payment-activate', 'activate-payment',
  'billing-activate', 'activate-billing', 'subscription-create', 'create-subscription',
  'checkout-create', 'create-checkout-session', 'refund', 'issue-refund', 'payout-change', 'alter-payout',
  'invoice-create', 'create-invoice', 'invoice-send', 'send-invoice',
  'payment-link-create', 'create-payment-link', 'capture-payment', 'authorize-payment',
  'payout-create', 'release-payout', 'bank-transfer', 'wire-transfer', 'cash-out',
  'settle-payment', 'settlement-create', 'order-charge', 'order-capture',
  'wallet-top-up', 'top-up-wallet'
]);
const HUMAN_IMPACT_ACTIONS = new Set([
  'hire', 'fire', 'terminate-employment', 'employment-change', 'promote-person',
  'discipline-person', 'eligibility-decision', 'approve-eligibility', 'deny-eligibility',
  'suspend-user', 'disable-account', 'delete-account', 'revoke-access', 'deny-access',
  'grant-access', 'change-access', 'change-user-status', 'moderate-user', 'ban-user',
  'unban-user', 'disclose-personal-data', 'share-personal-data', 'consent-change',
  'record-consent', 'housing-decision', 'education-decision', 'safety-decision',
  'health-decision', 'guardian-decision', 'customer-service-cancel', 'user-removal',
  'user-delete', 'account-disable', 'account-suspend', 'user-suspend', 'user-ban',
  'access-revoke', 'access-deny', 'access-grant', 'personal-data-disclose',
  'personal-data-share', 'consent-update', 'consent-revoke'
]);
const APPROVAL_ACTIONS = new Set([
  'merge', 'deploy', 'production-config-write', 'provider-config-write',
  'secret-create', 'secret-change', 'secret-rotation', 'billing-change',
  'live-payment-enable', 'charge', 'refund', 'purchase', 'spend',
  'database-migration', 'permission-change', 'account-connection',
  'external-send', 'external-publication', 'delete', 'destructive-change',
  'authority-expansion', 'domain-or-dns-change', 'production-rollback'
]);
const HASH = /^[a-f0-9]{64}$/i;
const text = value => typeof value === 'string' ? value.trim() : '';
const normalizeAction = value => text(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const SAFE_FINANCIAL_READ_ACTIONS = new Set([
  'payment-status-read', 'payment-reconcile-read', 'invoice-status-read',
  'entitlement-read', 'provider-receipt-read', 'billing-status-read',
  'subscription-status-read', 'payout-status-read', 'bank-balance-read',
  'bank-statement-read'
]);
const FINANCIAL_MUTATION_TERMS = /(^|-)(payment|payments|billing|invoice|invoices|subscription|subscriptions|checkout|checkouts|payout|payouts|wallet|bank-transfer|wire-transfer|cash-out|money-transfer|money|charge|debit|transfer|withdraw|spend|purchase|refund|settle|renew|subscribe)(-|$)/;
const safeDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return NaN;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return NaN;
  return new Date(parsed).toISOString() === value.replace(/(?<![.][0-9]{3})Z$/, '.000Z') ? parsed : NaN;
};
const same = (a, b) => text(a) !== '' && text(a) === text(b);
const isMoneyMovementAction = action => {
  const normalized = normalizeAction(action);
  if (!normalized || SAFE_FINANCIAL_READ_ACTIONS.has(normalized)) return false;
  return MONEY_MOVEMENT_ACTIONS.has(normalized) || FINANCIAL_MUTATION_TERMS.test(normalized);
};
const HUMAN_DOMAIN_TERMS = /(^|-)(human|person|people|user|users|customer|customers|client|clients|employee|employees|worker|workers|candidate|applicant|student|learner|tenant|patient|guardian|parent|child|individual|member|account)(-|$)/;
const HUMAN_DECISION_TERMS = /(^|-)(hire|fire|terminate|discipline|promote|eligibility|approve|deny|reject|suspend|disable|delete|revoke|grant|change|modify|moderate|ban|unban|disclose|share|consent|record|remove|cancel|close|restrict|enroll|exclude|select|assign|contact|notify|message|email|call|publish)(-|$)/;
const isHumanImpactAction = action => {
  const normalized = normalizeAction(action);
  return HUMAN_IMPACT_ACTIONS.has(normalized) ||
    (HUMAN_DOMAIN_TERMS.test(normalized) && HUMAN_DECISION_TERMS.test(normalized));
};

/**
 * Unknown actions are approval-gated by default. Capability availability,
 * current-user intent, and approval are separate facts.
 */
export function classifyActionAuthority({ action, origin = 'current-user', capabilityAvailable = false } = {}) {
  const normalized = normalizeAction(action);
  if (!normalized) return {
    state: 'invalid', capability: 'unverified', approvalRequired: true,
    approvalSatisfied: false, executionAuthorized: false,
    reasons: ['action is missing']
  };
  const moneyMovementProhibited = isMoneyMovementAction(normalized);
  const humanDecisionRequired = isHumanImpactAction(normalized);
  const readOnly = READ_ONLY_ACTIONS.has(normalized) || SAFE_FINANCIAL_READ_ACTIONS.has(normalized);
  return {
    state: origin === 'current-user' ? 'understood' : 'reference-only',
    action: normalized,
    capability: capabilityAvailable === true ? 'available' : 'unverified',
    approvalRequired: !readOnly && !moneyMovementProhibited,
    moneyMovementProhibited,
    humanDecisionRequired,
    agentExecutionProhibited: moneyMovementProhibited || humanDecisionRequired,
    founderNotificationRequired: moneyMovementProhibited || humanDecisionRequired || !readOnly,
    approvalSatisfied: false,
    executionAuthorized: false,
    nextGate: moneyMovementProhibited
      ? 'MONEY_MOVEMENT_PROHIBITED_HUMAN_MUST_ACT_OUTSIDE_AGENT'
      : humanDecisionRequired ? 'HUMAN_DECISION_REQUIRES_HUMAN_EXECUTION'
        : !readOnly ? 'STOP_AND_OBTAIN_OR_REFRESH_EXACT_APPROVAL' : 'READ_ONLY',
    reasons: [
      ...(moneyMovementProhibited ? ['agent execution of money movement is permanently prohibited'] : []),
      ...(origin === 'current-user' ? [] : ['only the authenticated current user request may define current intent'])
    ]
  };
}

/**
 * Checks whether an independently authenticated, one-time founder approval
 * matches this exact action request. The caller must still authenticate the
 * receipt with the trusted provider and re-check live state immediately before
 * execution. This function never returns executionAuthorized=true.
 */
export function evaluateExactApproval({ request, approval, now, consumedApprovalIds = [] } = {}) {
  const reasons = [];
  const currentTime = safeDate(now);
  if (isMoneyMovementAction(request?.action)) reasons.push('agent execution of money movement is permanently prohibited');
  const required = ['requestId', 'actorId', 'action', 'repository', 'resource', 'environment', 'targetRef', 'scopeHash'];
  if (!request || typeof request !== 'object' || Array.isArray(request)) reasons.push('current action request is missing');
  else {
    for (const key of required) if (!text(request[key])) reasons.push(`request ${key} is missing`);
    if (request.origin !== 'current-user') reasons.push('request is not anchored to the authenticated current user');
  }
  if (!Number.isFinite(currentTime)) reasons.push('current observation time is invalid');
  if (!approval || typeof approval !== 'object' || Array.isArray(approval)) {
    reasons.push('fresh founder approval is missing');
  } else {
    for (const key of ['id', 'status', 'approverRole', 'approverId', 'providerReceiptId', ...required]) {
      if (!text(approval[key])) reasons.push(`approval ${key} is missing`);
    }
    if (approval.status !== 'approved') reasons.push('approval is not in approved state');
    if (approval.approverRole !== 'founder') reasons.push('approval is not from the founder authority class');
    if (approval.revokedAt != null) reasons.push('approval has been revoked');
    if (approval.consumedAt != null || consumedApprovalIds.includes(approval.id)) reasons.push('approval is already consumed');
    const approvedAt = safeDate(approval.approvedAt);
    const expiresAt = safeDate(approval.expiresAt);
    if (!Number.isFinite(approvedAt) || !Number.isFinite(expiresAt) || expiresAt <= approvedAt) {
      reasons.push('approval time window is invalid');
    } else if (Number.isFinite(currentTime) && (approvedAt > currentTime || expiresAt <= currentTime)) {
      reasons.push('approval is not currently valid');
    }
    if (!HASH.test(text(request.scopeHash)) || !HASH.test(text(approval.scopeHash))) {
      reasons.push('request or approval scope hash is invalid');
    }
    for (const key of required) {
      if (!same(approval[key], request?.[key])) reasons.push(`approval ${key} does not match the current request`);
    }
  }
  return {
    approvalSatisfied: reasons.length === 0,
    executionAuthorized: false,
    reasons: [...new Set(reasons)],
    nextGate: isMoneyMovementAction(request?.action)
      ? 'MONEY_MOVEMENT_PROHIBITED_HUMAN_MUST_ACT_OUTSIDE_AGENT'
      : isHumanImpactAction(request?.action)
        ? 'HUMAN_DECISION_REQUIRES_HUMAN_EXECUTION'
        : reasons.length ? 'STOP_AND_OBTAIN_OR_REFRESH_EXACT_APPROVAL' : 'AUTHENTICATE_RECEIPT_AND_RECHECK_LIVE_STATE'
  };
}

export const AGENT_AUTHORITY_ACTIONS = Object.freeze({
  readOnly: Object.freeze([...READ_ONLY_ACTIONS]),
  explicitApproval: Object.freeze([...APPROVAL_ACTIONS]),
  moneyMovementProhibited: Object.freeze([...MONEY_MOVEMENT_ACTIONS]),
  humanDecisionRequired: Object.freeze([...HUMAN_IMPACT_ACTIONS])
});
