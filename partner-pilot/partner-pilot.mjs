import { createHash } from 'node:crypto';

const CONTROLS = ['agreement', 'tenantIsolation', 'billing', 'support', 'recovery'];
const UNAVAILABLE_GATES = [...CONTROLS, 'current_customer_evidence', 'operating_15_day_window',
  'external_customer_authorization', 'accountable_delivery_owner', 'production_operation_each_day',
  'task_quality_evaluation', 'customer_accepted_outcome'];
const DAY = 86_400_000;
const MAX_VERIFICATION_AGE = 120_000;
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const sha = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
const count = value => Number.isSafeInteger(value) && value > 0;
const time = value => {
  if (typeof value !== 'string') return NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms : NaN;
};
const hash = value => createHash('sha256').update(value).digest('hex');

function scopeOf(input) {
  if (!input) return null;
  const { opportunity, externalCustomer, task, deployment, bundle } = input;
  if (!digest(opportunity) || !digest(externalCustomer) || !digest(task) ||
      !sha(deployment) || !digest(bundle)) return null;
  return Object.freeze({ opportunity, externalCustomer, task, deployment, bundle });
}

export function partnerScopeDigest(scope) {
  const normalized = scopeOf(scope);
  if (!normalized) throw new TypeError('invalid_scope');
  return hash(JSON.stringify([normalized.opportunity, normalized.externalCustomer,
    normalized.task, normalized.deployment]));
}

function result(missing, evidenceState) {
  return { state: missing.length ? 'hold' : 'review', missing,
    evidenceState, draftOnly: true, canAuthorize: false, canSubmit: false };
}

// Advisory-only. The host must bind verifyBundle to a trusted, current, read-only
// evidence adapter. User-supplied booleans, callbacks from request bodies, and
// synthetic fixtures are not an independent verification or a customer record.
// No transport, signature service, customer store or partner submission is mounted here.
export function partnerGate(evidence = {}, { verifyBundle, clock = Date.now } = {}) {
  let scope, bundle, now;
  try {
    scope = scopeOf(evidence);
    if (!scope || typeof verifyBundle !== 'function') {
      return result([...UNAVAILABLE_GATES], 'unverified');
    }
    // No raw customer data or arbitrary caller keys enter the adapter.
    bundle = structuredClone(verifyBundle(scope));
    now = clock();
  } catch {
    return result([...UNAVAILABLE_GATES], 'unverified');
  }
  const verifiedAt = time(bundle?.verifiedAt);
  if (!Number.isSafeInteger(now) || !Number.isFinite(verifiedAt) ||
      now < verifiedAt || now - verifiedAt > MAX_VERIFICATION_AGE ||
      bundle?.verification !== 'trusted_adapter_reported' ||
      bundle?.bundle !== scope.bundle || bundle?.scopeDigest !== partnerScopeDigest(scope)) {
    return result([...UNAVAILABLE_GATES], 'unverified');
  }

  const missing = [];
  const used = new Set();
  // Every role must have its own exact scope-bound evidence reference, not a bool.
  const receipt = (record, kind) => {
    if (!record || record.kind !== kind || record.scopeDigest !== bundle.scopeDigest ||
        !digest(record.evidenceRef) || used.has(record.evidenceRef)) return false;
    const observedAt = time(record.observedAt);
    if (!Number.isFinite(observedAt) || observedAt > verifiedAt) return false;
    used.add(record.evidenceRef);
    return true;
  };
  for (const key of CONTROLS) {
    if (!receipt(bundle.controls?.[key], key) || bundle.controls[key].passed !== true) missing.push(key);
  }

  const start = time(bundle.window?.start);
  const end = time(bundle.window?.end);
  const window = Number.isFinite(start) && start % DAY === 0 && end === start + 15 * DAY &&
    end <= verifiedAt;
  if (!window) missing.push('operating_15_day_window');

  const owner = bundle.authorization;
  if (!receipt(owner, 'customer_authorization') || owner.customerType !== 'external' ||
      owner.signerRole !== 'customer_owner' || owner.authorized !== true ||
      owner.revoked !== false || !window || !(time(owner.observedAt) <= start) ||
      !(time(owner.validFrom) <= start) || !(time(owner.validThrough) >= end) ||
      !(time(owner.validThrough) >= verifiedAt)) missing.push('external_customer_authorization');

  // Separate provider accountability from external customer authorization.
  // Only a scoped opaque role reference is required; never a name or contact.
  const delivery = bundle.deliveryOwner;
  const deliveryAssigned = receipt(delivery, 'delivery_owner_assignment') &&
    delivery.role === 'delivery_owner' && delivery.organizationRole === 'delivery_provider' &&
    digest(delivery.ownerRef) && delivery.assigned === true && delivery.active === true &&
    window && time(delivery.observedAt) <= start && time(delivery.validFrom) <= start &&
    time(delivery.validThrough) >= end && time(delivery.validThrough) >= verifiedAt;
  if (!deliveryAssigned) missing.push('accountable_delivery_owner');

  const days = bundle.operatingDays;
  let allDays = window && Array.isArray(days) && days.length === 15;
  if (allDays) {
    // Array.prototype.every skips sparse holes. Require each exact own position.
    for (let i = 0; i < 15; i++) {
      if (!Object.hasOwn(days, i)) { allDays = false; break; }
      const day = days[i];
      if (!receipt(day, 'production_operation') ||
          day.environment !== 'production' || day.deployment !== scope.deployment ||
          !deliveryAssigned || day.deliveryOwnerRef !== delivery.ownerRef ||
          time(day.start) !== start + i * DAY || time(day.end) !== start + (i + 1) * DAY ||
          !(time(day.observedAt) >= time(day.end)) || !count(day.completedTasks)) {
        allDays = false; break;
      }
    }
  }
  if (!allDays) missing.push('production_operation_each_day');

  const plan = bundle.qualityPlan;
  const quality = bundle.quality;
  if (!receipt(plan, 'quality_plan') || !window || !(time(plan.observedAt) <= start) ||
      plan.task !== scope.task || !digest(plan.testPlan) || !count(plan.requiredCases) ||
      !count(plan.requiredPasses) || plan.requiredPasses > plan.requiredCases ||
      !receipt(quality, 'quality_result') || quality.task !== scope.task ||
      quality.testPlan !== plan.testPlan || quality.deployment !== scope.deployment ||
      quality.environment !== 'production' || !(time(quality.observedAt) >= end) ||
      quality.total !== plan.requiredCases ||
      !count(quality.passed) || quality.passed < plan.requiredPasses ||
      quality.passed > quality.total || quality.criticalFailures !== 0) missing.push('task_quality_evaluation');

  const target = bundle.outcomeTarget;
  const outcome = bundle.outcome;
  const finite = value => typeof value === 'number' && Number.isFinite(value);
  if (!receipt(target, 'outcome_target') || !window || !(time(target.observedAt) <= start) ||
      !digest(target.metric) || !finite(target.baseline) || !finite(target.target) ||
      !['higher', 'lower'].includes(target.direction) ||
      !(target.direction === 'higher' ? target.target > target.baseline : target.target < target.baseline) ||
      !receipt(outcome, 'customer_outcome') || outcome.metric !== target.metric ||
      !finite(outcome.actual) || !(time(outcome.observedAt) >= end) ||
      !(target.direction === 'higher' ? outcome.actual >= target.target : outcome.actual <= target.target) ||
      outcome.customerAcceptance !== 'accepted' || outcome.signerRole !== 'customer_owner') {
    missing.push('customer_accepted_outcome');
  }
  return result(missing, missing.length ? 'incomplete_adapter_report' : 'complete_adapter_report');
}
