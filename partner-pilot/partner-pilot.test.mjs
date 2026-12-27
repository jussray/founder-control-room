import test from 'node:test';
import assert from 'node:assert/strict';
import { partnerGate, partnerScopeDigest } from './partner-pilot.mjs';
const ref = n => n.toString(16).padStart(64, '0');
const scope = { opportunity: ref(1), externalCustomer: ref(2), task: ref(3), deployment: 'a'.repeat(40), bundle: ref(4) };
const start = Date.parse('2026-12-01T00:00:00.000Z'), DAY = 86400000, end = start + DAY * 15;
const iso = ms => new Date(ms).toISOString();
const now = end + DAY;
const record = (kind, n, observedAt, extra = {}) => ({
  kind, scopeDigest: partnerScopeDigest(scope), evidenceRef: ref(n), observedAt: iso(observedAt), ...extra,
});
function fixture() {
  return {
    verification: 'trusted_adapter_reported', verifiedAt: iso(now), bundle: scope.bundle,
    scopeDigest: partnerScopeDigest(scope), window: { start: iso(start), end: iso(end) },
    controls: Object.fromEntries(['agreement', 'tenantIsolation', 'billing', 'support', 'recovery']
      .map((kind, i) => [kind, record(kind, i + 10, start, { passed: true })])),
    authorization: record('customer_authorization', 20, start - DAY, { customerType: 'external',
      signerRole: 'customer_owner', authorized: true, revoked: false, validFrom: iso(start - DAY), validThrough: iso(now + DAY) }),
    deliveryOwner: record('delivery_owner_assignment', 21, start-DAY, { role:'delivery_owner',
      organizationRole:'delivery_provider', ownerRef:ref(102), assigned:true, active:true,
      validFrom:iso(start-DAY), validThrough:iso(now+DAY) }),
    operatingDays: Array.from({ length: 15 }, (_, i) => record('production_operation', 30 + i,
      start + (i + 1) * DAY, { start: iso(start + i * DAY), end: iso(start + (i+1) * DAY),
      environment: 'production', deployment: scope.deployment, deliveryOwnerRef:ref(102), completedTasks: 3 })),
    qualityPlan: record('quality_plan', 50, start - DAY, { task: scope.task, testPlan: ref(100), requiredCases: 10, requiredPasses: 9 }),
    quality: record('quality_result', 51, end, { task: scope.task, testPlan: ref(100), deployment: scope.deployment,
      environment: 'production', total: 10, passed: 9, criticalFailures: 0 }),
    outcomeTarget: record('outcome_target', 52, start - DAY, { metric: ref(101), baseline: 20, target: 10, direction: 'lower' }),
    outcome: record('customer_outcome', 53, end, { metric: ref(101), actual: 8, customerAcceptance: 'accepted', signerRole: 'customer_owner' }),
  };
}
const run = (bundle, input = scope, time = now) => partnerGate(input, { verifyBundle: () => bundle, clock: () => time });
function holds(bundle, missing) {
  const result = run(bundle);
  assert.equal(result.state, 'hold');
  assert.ok(result.missing.includes(missing));
  assert.equal(result.canSubmit, false);
  assert.equal(result.canAuthorize, false);
}
test('legacy booleans cannot authorize or mark delivery review', () => {
  const result = partnerGate({ agreement:true, tenantIsolation:true, billing:true, support:true, recovery:true });
  assert.equal(result.state,'hold'); assert.equal(result.canAuthorize,false);
  assert.equal(result.evidenceState,'unverified');
});
test('synthetic complete authenticated-adapter report only permits draft review', () => {
  assert.deepEqual(run(fixture()), {state:'review', missing:[], evidenceState:'complete_adapter_report',
    draftOnly:true, canAuthorize:false, canSubmit:false});
});
test('read-only adapter receives only a frozen exact scope', () => {
  const result = partnerGate({...scope, privateNote:'do not disclose'}, {clock:()=>now, verifyBundle: input => {
    assert.deepEqual(input,scope); assert.ok(Object.isFrozen(input)); return fixture();
  }});
  assert.equal(result.state,'review'); assert.ok(!JSON.stringify(result).includes(scope.externalCustomer));
});
test('verification absent, stale, future, cross-scope or wrong bundle fails closed', () => {
  assert.equal(partnerGate(scope).evidenceState,'unverified');
  for (const edits of [{verification:'verified'}, {bundle:ref(999)}, {scopeDigest:ref(999)},
    {verifiedAt:iso(now-120001)}, {verifiedAt:iso(now+1)}]) {
    assert.equal(run({...fixture(),...edits}).state,'hold');
  }
  assert.equal(run(fixture(), {...scope, task:ref(999)}).state,'hold');
  assert.equal(partnerGate(scope,{verifyBundle:()=>{throw Error('private@example.invalid')},clock:()=>now}).state,'hold');
});
test('five readiness controls require real scope-bound receipts',()=>{
  const b=fixture(); b.controls.billing=true; holds(b,'billing');
  const c=fixture(); c.controls.support.scopeDigest=ref(999); holds(c,'support');
  const d=fixture(); d.controls.recovery.evidenceRef=d.controls.agreement.evidenceRef; holds(d,'recovery');
});
test('external owner authorization must cover entire operating window and remain current',()=>{
  for (const mutation of [{customerType:'internal'}, {signerRole:'employee'}, {revoked:true},
    {validFrom:iso(start+1)}, {validThrough:iso(end-1)}, {validThrough:iso(now-1)},
    {observedAt:iso(start+1)}, {authorized:'true'}]) {
    const b=fixture(); Object.assign(b.authorization,mutation); holds(b,'external_customer_authorization');
  }
});
test('15 complete days, not elapsed calendar labels or staging',()=>{
  const b=fixture(); b.window.end=iso(end-1); holds(b,'operating_15_day_window');
  const c=fixture(); c.operatingDays.pop(); holds(c,'production_operation_each_day');
  for (const mutation of [{environment:'staging'}, {completedTasks:0}, {deployment:'b'.repeat(40)},
    {start:iso(start+1)}, {observedAt:iso(start+DAY-1)}]) {
    const d=fixture(); Object.assign(d.operatingDays[0],mutation); holds(d,'production_operation_each_day');
  }
  const e=fixture(); e.operatingDays[1].evidenceRef=e.operatingDays[0].evidenceRef; holds(e,'production_operation_each_day');
});
test('task-specific quality acceptance is predeclared, exact deployed scope, no critical failure',()=>{
  for (const mutation of [{task:ref(999)}, {testPlan:ref(999)}, {deployment:'b'.repeat(40)},
    {passed:8}, {passed:11}, {criticalFailures:1}, {total:11}, {environment:'local'}, {observedAt:iso(end-1)}]) {
    const b=fixture(); Object.assign(b.quality,mutation); holds(b,'task_quality_evaluation');
  }
  const c=fixture(); c.qualityPlan.observedAt=iso(start+1); holds(c,'task_quality_evaluation');
});
test('customer accepted measurable outcome must beat predeclared baseline and meet target',()=>{
  for (const mutation of [{actual:11}, {metric:ref(999)}, {actual:NaN}, {customerAcceptance:'pending'}, {signerRole:'founder'},
    {observedAt:iso(end-1)}]) {
    const b=fixture(); Object.assign(b.outcome,mutation); holds(b,'customer_accepted_outcome');
  }
  const c=fixture(); c.outcomeTarget.target=20; holds(c,'customer_accepted_outcome');
  const d=fixture(); d.outcomeTarget.observedAt=iso(start+1); holds(d,'customer_accepted_outcome');
});
test('scope getter is read once and later callback clock is authoritative', () => {
  let reads=0;
  const input={...scope, get task(){ return ++reads===1 ? scope.task : 'private@example.invalid' }};
  let seen;
  const result=partnerGate(input, {verifyBundle: s=>{seen=s;return fixture()},clock:()=>now});
  assert.equal(result.state,'review'); assert.equal(reads,1); assert.equal(seen.task,scope.task);
  let clock=now;
  const stale=partnerGate(scope,{verifyBundle:()=>{clock+=120001;return fixture()},clock:()=>clock});
  assert.equal(stale.state,'hold');
});
test('sparse operating days cannot count as 15 production receipts', () => {
  const empty=fixture(); empty.operatingDays=Array(15); holds(empty,'production_operation_each_day');
});
test('missing individual operating day cannot count as 15 receipts',()=>{
  const gap=fixture(); delete gap.operatingDays[8]; holds(gap,'production_operation_each_day');
});
test('a distinct scope-bound accountable delivery owner is required', () => {
  const b=fixture(); delete b.deliveryOwner; holds(b,'accountable_delivery_owner');
  for (const mutation of [{scopeDigest:ref(999)}, {kind:'customer_authorization'}, {role:'customer_owner'},
    {organizationRole:'external_customer'}, {assigned:false}, {active:false}, {ownerRef:'private@example.invalid'},
    {observedAt:iso(start+1)}, {validFrom:iso(start+1)}, {validThrough:iso(end-1)}]) {
    const c=fixture(); Object.assign(c.deliveryOwner,mutation); holds(c,'accountable_delivery_owner');
  }
  const d=fixture(); d.deliveryOwner.evidenceRef=d.authorization.evidenceRef; holds(d,'accountable_delivery_owner');
  const e=fixture(); e.operatingDays[8].deliveryOwnerRef=ref(999); holds(e,'production_operation_each_day');
});
