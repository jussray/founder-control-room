import { supabase } from './supabaseClient.js';

const TRUTH_CLASSIFICATIONS = new Set(['verified', 'inferred', 'unknown', 'blocked', 'conflicted', 'stale']);

function normalizeTruthClassification(value: unknown) {
  const candidate = String(value ?? '').trim().toLowerCase();
  return TRUTH_CLASSIFICATIONS.has(candidate) ? candidate : 'unknown';
}

function hasEvidence(value: unknown) {
  const record = (entry: unknown): boolean => Boolean(entry && typeof entry === 'object'
    && !Array.isArray(entry) && Object.keys(entry as Record<string, unknown>).length > 0);
  // Legacy evidence may be recorded but never proves an exact release by itself.
  return Array.isArray(value) ? value.length > 0 && value.every(record) : record(value);
}

function hasRecoveryMode(value: unknown) {
  return Boolean(value && typeof value === 'object' && Object.keys(value as Record<string, unknown>).length > 0);
}

export function toProjectShellStateView(raw: {
  truth: any;
  continuity: any;
  outcome: any;
  resources: any[] | null;
  recovery: any;
}, now = new Date()) {
  const classification = normalizeTruthClassification(raw.truth?.classification);
  const time = now.getTime();
  const observed = Date.parse(raw.truth?.observed_at ?? '');
  const expiry = Date.parse(raw.truth?.expires_at ?? '');
  const invalidTruthTime = !Number.isFinite(time) || !Number.isFinite(observed)
    || observed > time || !Number.isFinite(expiry) || expiry <= observed;
  const truthExpired = Number.isFinite(expiry) && expiry <= time;
  const conflicts = raw.truth?.conflicts;
  const conflictCount = Array.isArray(conflicts) ? conflicts.length : 0;
  const malformedConflicts = raw.truth != null && !Array.isArray(conflicts);
  const continuityPresent = Boolean(raw.continuity);
  const continuityValid = continuityPresent
    && !raw.continuity.invalidated_at
    && Number.isFinite(Date.parse(raw.continuity.valid_until ?? ''))
    && Date.parse(raw.continuity.valid_until) > time;
  const continuityBreaksTruth = continuityPresent && !continuityValid;
  const outcomeHasEvidence = hasEvidence(raw.outcome?.evidence);
  const effectiveClassification = classification !== 'verified' ? classification
    : conflictCount > 0 ? 'conflicted'
    : malformedConflicts || invalidTruthTime ? 'unknown'
    : truthExpired || continuityBreaksTruth ? 'stale'
    : classification;

  return {
    available: true as const,
    classification: effectiveClassification,
    reason: raw.truth
      ? conflictCount > 0
        ? 'truth_snapshot_conflict'
        : malformedConflicts || invalidTruthTime
          ? 'truth_snapshot_invalid'
          : truthExpired
        ? 'truth_snapshot_expired'
        : continuityBreaksTruth
          ? 'continuity_invalidated'
          : null
      : 'no_truth_snapshot',
    truth: raw.truth ? {
      observedAt: raw.truth.observed_at ?? null,
      expiresAt: raw.truth.expires_at ?? null,
      conflictCount,
    } : null,
    continuity: {
      present: continuityPresent,
      valid: continuityValid,
      validUntil: raw.continuity?.valid_until ?? null,
      invalidatedAt: raw.continuity?.invalidated_at ?? null,
    },
    outcome: raw.outcome ? {
      classification: raw.outcome.classification ?? 'unknown',
      observedAt: raw.outcome.observed_at ?? null,
      hasEvidence: outcomeHasEvidence,
    } : null,
    resources: (raw.resources ?? []).map((resource) => ({
      type: resource.resource_type,
      unit: resource.unit,
      ceiling: resource.ceiling ?? null,
      consumed: resource.consumed ?? 0,
    })),
    recovery: raw.recovery ? {
      status: raw.recovery.status ?? 'planned',
      modesAvailable: ['rollback', 'retry', 'reconcile', 'compensate', 'abandon'].filter((mode) => hasRecoveryMode(raw.recovery?.[mode])),
    } : null,
    // The current durable schema does not bind this independently selected
    // outcome row to a truth snapshot, release SHA, check and environment.
    // Never promote a project-level observation into an exact outcome claim.
    outcomeEvidenceScope: outcomeHasEvidence ? 'unbound' as const : 'none' as const,
    mayClaimVerifiedOutcome: false,
  };
}

export async function readProjectShellState(projectId: string) {
  const [truth, continuity, outcome, resources, recovery] = await Promise.all([
    supabase.from('truth_snapshots').select('classification, observed_at, expires_at, conflicts').eq('project_id', projectId).order('observed_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('continuity_records').select('valid_until, invalidated_at').eq('project_id', projectId).is('task_id', null).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('outcomes').select('classification, observed_at, evidence').eq('project_id', projectId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('resource_budgets').select('resource_type, unit, ceiling, consumed').eq('project_id', projectId).order('updated_at', { ascending: false }),
    supabase.from('recovery_plans').select('status, rollback, retry, reconcile, compensate, abandon').eq('project_id', projectId).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
  ]);

  const errors = [truth.error, continuity.error, outcome.error, resources.error, recovery.error].filter(Boolean);
  if (errors.length) {
    return {
      available: false as const,
      classification: 'unknown' as const,
      reason: 'canonical_shell_state_unavailable',
      truth: null,
      continuity: { present: false, valid: false, validUntil: null, invalidatedAt: null },
      outcome: null,
      resources: [],
      recovery: null,
      outcomeEvidenceScope: 'none' as const,
      mayClaimVerifiedOutcome: false,
    };
  }

  return toProjectShellStateView({
    truth: truth.data,
    continuity: continuity.data,
    outcome: outcome.data,
    resources: resources.data,
    recovery: recovery.data,
  });
}
