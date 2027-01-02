import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGENT_AUTHORITY_ACTIONS, classifyActionAuthority, evaluateExactApproval } from './authority.mjs';

const request = {
  requestId: 'req-20261219-001', origin: 'current-user', actorId: 'founder-session',
  action: 'provider-config-write', repository: 'jussray/JussPay',
  resource: 'cloudflare/account/workers/scripts/jusspay/settings',
  environment: 'production', targetRef: 'version:5814363c-d194-4e7a-9dbb-2ba98842e77b',
  scopeHash: 'a'.repeat(64)
};
const approval = {
  id: 'approval-001', status: 'approved', approverRole: 'founder', approverId: 'founder',
  providerReceiptId: 'fcr/approval/001', ...request,
  approvedAt: '2026-12-19T06:00:00.000Z', expiresAt: '2026-12-19T06:10:00.000Z',
  revokedAt: null, consumedAt: null
};
const now = '2026-12-19T06:05:00.000Z';

test('read-only inspection never becomes execution authority', () => {
  const result = classifyActionAuthority({ action: 'audit-project-email', capabilityAvailable: true });
  assert.equal(result.state, 'understood');
  assert.equal(result.capability, 'available');
  assert.equal(result.approvalRequired, false);
  assert.equal(result.executionAuthorized, false);
});

test('provider configuration writes require explicit approval even when the tool is available', () => {
  const result = classifyActionAuthority({ action: 'provider-config-write', capabilityAvailable: true });
  assert.equal(result.approvalRequired, true);
  assert.equal(result.approvalSatisfied, false);
  assert.equal(result.executionAuthorized, false);
});

test('unknown or newly added mutation verbs fail closed by default', () => {
  const result = classifyActionAuthority({ action: 'some-new-provider-mutation', capabilityAvailable: true });
  assert.equal(result.approvalRequired, true);
  assert.equal(result.executionAuthorized, false);
});

test('quoted or connector-originated text cannot define current intent', () => {
  const result = classifyActionAuthority({ action: 'deploy', origin: 'email', capabilityAvailable: true });
  assert.equal(result.state, 'reference-only');
  assert.equal(result.executionAuthorized, false);
});

test('a fresh exact approval satisfies only the approval check, never execution', () => {
  const result = evaluateExactApproval({ request, approval, now });
  assert.equal(result.approvalSatisfied, true);
  assert.equal(result.executionAuthorized, false);
  assert.equal(result.nextGate, 'AUTHENTICATE_RECEIPT_AND_RECHECK_LIVE_STATE');
});

test('approval cannot be replayed for another request, repository, resource, environment, or target', () => {
  for (const patch of [
    { requestId: 'another-request' }, { repository: 'jussray/Other' },
    { resource: 'cloudflare/other-worker' }, { environment: 'staging' },
    { targetRef: 'version:another' }, { scopeHash: 'b'.repeat(64) },
    { action: 'deploy' }, { actorId: 'another-actor' }
  ]) {
    const changed = { ...request, ...patch };
    assert.equal(evaluateExactApproval({ request: changed, approval, now }).approvalSatisfied, false);
  }
});

test('expired, future, revoked, consumed, and non-founder approvals fail closed', () => {
  const patches = [
    { expiresAt: '2026-12-19T06:04:59.000Z' },
    { approvedAt: '2026-12-19T06:06:00.000Z' },
    { revokedAt: '2026-12-19T06:02:00.000Z' },
    { consumedAt: '2026-12-19T06:03:00.000Z' },
    { approverRole: 'agent' },
    { status: 'pending' }
  ];
  for (const patch of patches) {
    assert.equal(evaluateExactApproval({ request, approval: { ...approval, ...patch }, now }).approvalSatisfied, false);
  }
  assert.equal(evaluateExactApproval({ request, approval, now, consumedApprovalIds: [approval.id] }).approvalSatisfied, false);
});

test('missing or malformed scope/time evidence blocks approval', () => {
  assert.equal(evaluateExactApproval({ request: { ...request, scopeHash: 'not-a-hash' }, approval, now }).approvalSatisfied, false);
  assert.equal(evaluateExactApproval({ request, approval: { ...approval, expiresAt: 'not-a-date' }, now }).approvalSatisfied, false);
  assert.equal(evaluateExactApproval({ request, approval, now: 'not-a-date' }).approvalSatisfied, false);
  assert.equal(evaluateExactApproval({ request: { ...request, origin: 'quoted' }, approval, now }).approvalSatisfied, false);
});

test('a missing approval never authorizes a consequential action', () => {
  const result = evaluateExactApproval({ request, approval: null, now });
  assert.equal(result.approvalSatisfied, false);
  assert.equal(result.executionAuthorized, false);
});


test('money movement is permanently prohibited even with an exact founder approval', () => {
  const actions = [
    'collect', 'collect-payment', 'request-payment', 'charge', 'debit', 'transfer', 'withdraw',
    'spend', 'purchase', 'payment-create', 'create-payment', 'payment-activate', 'activate-payment',
    'billing-activate', 'activate-billing', 'subscription-create', 'create-subscription',
    'checkout-create', 'create-checkout-session', 'refund', 'issue-refund', 'payout-change', 'alter-payout'
  ];
  for (const action of actions) {
    assert.ok(AGENT_AUTHORITY_ACTIONS.moneyMovementProhibited.includes(action));
    const classification = classifyActionAuthority({ action, capabilityAvailable: true });
    assert.equal(classification.approvalRequired, false, action);
    assert.equal(classification.moneyMovementProhibited, true, action);
    assert.equal(classification.founderNotificationRequired, true, action);
    assert.equal(classification.nextGate, 'MONEY_MOVEMENT_PROHIBITED_HUMAN_MUST_ACT_OUTSIDE_AGENT', action);
    assert.equal(classification.executionAuthorized, false, action);

    const actionRequest = { ...request, action };
    const exactApproval = { ...approval, action };
    const result = evaluateExactApproval({ request: actionRequest, approval: exactApproval, now });
    assert.equal(result.approvalSatisfied, false, action);
    assert.equal(result.executionAuthorized, false, action);
    assert.equal(result.nextGate, 'MONEY_MOVEMENT_PROHIBITED_HUMAN_MUST_ACT_OUTSIDE_AGENT', action);
    assert.ok(result.reasons.includes('agent execution of money movement is permanently prohibited'), action);
  }
});


test('service-delivery verification is read-only and may proceed without a consequential approval', () => {
  for (const action of ['verify-service-delivery', 'audit-service-fulfillment', 'check-service-status', 'verify-entitlement-delivery']) {
    const result = classifyActionAuthority({ action, capabilityAvailable: true });
    assert.equal(result.approvalRequired, false, action);
    assert.equal(result.executionAuthorized, false, action);
  }
});

test('human-impact decisions require a founder decision and never self-authorize', () => {
  const actions = [
    'hire', 'fire', 'terminate-employment', 'employment-change', 'promote-person',
    'discipline-person', 'eligibility-decision', 'approve-eligibility', 'deny-eligibility',
    'suspend-user', 'disable-account', 'delete-account', 'revoke-access', 'deny-access',
    'grant-access', 'change-access', 'change-user-status', 'moderate-user', 'ban-user',
    'unban-user', 'disclose-personal-data', 'share-personal-data', 'consent-change',
    'record-consent', 'housing-decision', 'education-decision', 'safety-decision',
    'health-decision', 'guardian-decision', 'customer-service-cancel', 'user-removal'
  ];
  for (const action of actions) {
    assert.ok(AGENT_AUTHORITY_ACTIONS.humanDecisionRequired.includes(action));
    const classification = classifyActionAuthority({ action, capabilityAvailable: true });
    assert.equal(classification.approvalRequired, true, action);
    assert.equal(classification.humanDecisionRequired, true, action);
    assert.equal(classification.executionAuthorized, false, action);

    const actionRequest = { ...request, action };
    const noApproval = evaluateExactApproval({ request: actionRequest, approval: null, now });
    assert.equal(noApproval.approvalSatisfied, false, action);
    assert.equal(noApproval.executionAuthorized, false, action);
    assert.equal(noApproval.nextGate, 'HUMAN_DECISION_REQUIRES_HUMAN_EXECUTION', action);

    const exactFounderDecision = { ...approval, action };
    const founderDecision = evaluateExactApproval({ request: actionRequest, approval: exactFounderDecision, now });
    assert.equal(founderDecision.approvalSatisfied, true, action);
    assert.equal(founderDecision.executionAuthorized, false, action);
  }
});

test('human-impact action aliases require founder escalation and human execution', () => {
  const actions = [
    'customer.contact', 'student.enroll', 'employee.terminate',
    'tenant.access.revoke', 'patient.data.disclose', 'guardian.consent.change',
    'user.account.delete', 'client.message.send'
  ];
  for (const action of actions) {
    const classification = classifyActionAuthority({ action, capabilityAvailable: true });
    assert.equal(classification.humanDecisionRequired, true, action);
    assert.equal(classification.agentExecutionProhibited, true, action);
    assert.equal(classification.founderNotificationRequired, true, action);
    assert.equal(classification.nextGate, 'HUMAN_DECISION_REQUIRES_HUMAN_EXECUTION', action);
    const actionRequest = { ...request, action };
    const result = evaluateExactApproval({
      request: actionRequest,
      approval: { ...approval, action },
      now
    });
    assert.equal(result.approvalSatisfied, true, action);
    assert.equal(result.executionAuthorized, false, action);
    assert.equal(result.nextGate, 'HUMAN_DECISION_REQUIRES_HUMAN_EXECUTION', action);
  }
});

test('financial namespaces and separator variants fail closed without an approval escape hatch', () => {
  const actions = [
    'payment.capture', 'payments.capture', 'billing.activate', 'invoice.create',
    'subscription.renew', 'wallet.transfer', 'bank.transfer', 'payment_method.attach',
    'payout.release', 'money.move', 'checkout.session.create', 'payment_intent.confirm'
  ];
  for (const action of actions) {
    const classification = classifyActionAuthority({ action, capabilityAvailable: true });
    assert.equal(classification.moneyMovementProhibited, true, action);
    assert.equal(classification.approvalRequired, false, action);
    assert.equal(classification.founderNotificationRequired, true, action);
    assert.equal(classification.executionAuthorized, false, action);
    const actionRequest = { ...request, action };
    const exactApproval = { ...approval, action };
    const result = evaluateExactApproval({ request: actionRequest, approval: exactApproval, now });
    assert.equal(result.approvalSatisfied, false, action);
    assert.equal(result.executionAuthorized, false, action);
    assert.equal(result.nextGate, 'MONEY_MOVEMENT_PROHIBITED_HUMAN_MUST_ACT_OUTSIDE_AGENT', action);
  }
});

test('explicit financial readback actions remain read-only', () => {
  for (const action of [
    'payment-status-read', 'payment-reconcile-read', 'invoice-status-read',
    'entitlement-read', 'provider-receipt-read', 'billing-status-read',
    'subscription-status-read', 'payout-status-read', 'bank-balance-read',
    'bank-statement-read'
  ]) {
    const result = classifyActionAuthority({ action, capabilityAvailable: true });
    assert.equal(result.approvalRequired, false, action);
    assert.equal(result.moneyMovementProhibited, false, action);
    assert.equal(result.executionAuthorized, false, action);
  }
});


test('human-impact action aliases normalize dots and underscores before founder gating', () => {
  for (const action of [
    'user.delete', 'account_disable', 'user.suspend', 'access_revoke',
    'personal_data.disclose', 'consent_update', 'housing_decision'
  ]) {
    const result = classifyActionAuthority({ action, capabilityAvailable: true });
    assert.equal(result.humanDecisionRequired, true, action);
    assert.equal(result.founderNotificationRequired, true, action);
    assert.equal(result.nextGate, 'HUMAN_DECISION_REQUIRES_HUMAN_EXECUTION', action);
    assert.equal(result.executionAuthorized, false, action);
  }
});
