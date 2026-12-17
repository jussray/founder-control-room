/**
 * CheckRunController
 *
 * Triggered by GitHub check_run events.
 * Reads current check status → normalizes to Evidence → stores in Postgres.
 * Enqueues MissionController if all required checks for a mission are resolved.
 */

import { supabase } from '../lib/supabaseClient.js';
import { BaseController } from './base.js';
import { enqueueReconcile } from '../events/outbox.js';
import { matchesExactHead, normalizeExactHeadSha } from '../reconciliation/types.js';
import { buildCheckRemediationProposal } from '../lib/remediationSignal.js';
import type {
  ReconcileRequest,
  ReconcileResult,
  EvidenceRecord,
  EvidenceKind,
  EvidenceStatus,
} from '../reconciliation/types.js';

const CHECK_NAME_TO_KIND: Record<string, EvidenceKind> = {
  typecheck: 'typecheck',
  'type-check': 'typecheck',
  tsc: 'typecheck',
  lint: 'lint',
  eslint: 'lint',
  'unit-tests': 'unit_test',
  'unit tests': 'unit_test',
  vitest: 'unit_test',
  jest: 'unit_test',
  playwright: 'browser_test',
  'playwright brand moat': 'browser_test',
  'rls-audit': 'rls_audit',
  'security-scan': 'security_scan',
  sonarqube: 'security_scan',
  'deployment boundary': 'security_scan',
  'production build': 'integration_test',
  build: 'integration_test',
  'qodo-contracts': 'integration_test',
};

function mapConclusion(conclusion: string | null): EvidenceStatus {
  if (conclusion === 'success') return 'pass';
  if (conclusion === 'neutral' || conclusion === 'skipped') return 'warn';
  if (conclusion === null) return 'pending';
  return 'fail';
}

function resolveKind(checkName: string): EvidenceKind {
  const normalized = checkName.toLowerCase().trim();
  const exact = CHECK_NAME_TO_KIND[normalized];
  if (exact) return exact;

  if (normalized.includes('playwright') || normalized.includes('browser')) return 'browser_test';
  if (normalized.includes('typecheck') || normalized.includes('type check') || normalized.includes('tsc')) {
    return 'typecheck';
  }
  if (normalized.includes('lint')) return 'lint';
  if (normalized.includes('unit') || normalized.includes('vitest') || normalized.includes('jest')) {
    return 'unit_test';
  }
  if (normalized.includes('security') || normalized.includes('sonar') || normalized.includes('boundary')) {
    return 'security_scan';
  }
  if (normalized.includes('build') || normalized.includes('compile')) return 'integration_test';

  // Unknown checks are retained as provenance but cannot accidentally satisfy
  // a concrete required check such as typecheck or Playwright.
  return 'artifact_provenance';
}

export class CheckRunController extends BaseController {
  readonly name = 'CheckRunController';

  protected async reconcile(req: ReconcileRequest): Promise<ReconcileResult> {
    const { projectId, resourceId, sourceEventId } = req;

    if (!resourceId) {
      return this.done('converged', 'No resourceId – nothing to reconcile');
    }

    if (!sourceEventId) return this.done('blocked', 'Missing source check event identity');

    const { data: event } = await supabase
      .from('provider_events')
      .select('payload, project_id, provider, event_type')
      .eq('id', sourceEventId)
      .single();

    if (!event) {
      return this.done('retry', `Event ${sourceEventId} not found`);
    }

    if (event.project_id !== projectId || event.provider !== 'github' || event.event_type !== 'check_run') {
      return this.done('blocked', 'Check event identity does not match its reconciliation scope');
    }

    const payload = event.payload as Record<string, unknown> | null;
    const checkRun = payload?.['check_run'] as Record<string, unknown> | undefined;
    const checkId = checkRun?.['id'];
    // Bind the saved provider observation to the identity of the queued check.
    // Historical rows without a retained check ID are not exact-check proof.
    if (!checkRun || typeof checkId !== 'number' || !Number.isSafeInteger(checkId) ||
        checkId < 1 || String(checkId) !== resourceId) {
      return this.done('blocked', 'Persisted check identity is absent or does not match the queued check');
    }

    const checkName = (checkRun['name'] as string) ?? 'unknown';
    const conclusion = (checkRun['conclusion'] as string | null) ?? null;
    const headSha = normalizeExactHeadSha(checkRun['head_sha']) ?? undefined;
    const detailsUrl = (checkRun['details_url'] as string) ?? undefined;

    const evidenceRecord: EvidenceRecord = {
      projectId,
      subject: `check:${checkName}`,
      kind: resolveKind(checkName),
      status: mapConclusion(conclusion),
      provider: 'github',
      commitSha: headSha,
      detailsRef: detailsUrl,
    };

    const { data: mission } = await supabase
      .from('missions')
      .select('id, status, policy_snapshot')
      .eq('project_id', projectId)
      .in('status', ['sandboxed', 'in_review'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const expectedHeadSha = mission?.policy_snapshot?.expectedHeadSha;
    const headMatches = matchesExactHead(expectedHeadSha, headSha);
    if (mission && headMatches) {
      evidenceRecord.missionId = mission.id;
    }

    const { data: inserted, error } = await supabase
      .from('evidence')
      .insert({
        project_id: evidenceRecord.projectId,
        mission_id: evidenceRecord.missionId ?? null,
        subject: evidenceRecord.subject,
        kind: evidenceRecord.kind,
        status: evidenceRecord.status,
        provider: evidenceRecord.provider,
        commit_sha: evidenceRecord.commitSha ?? null,
        details_ref: evidenceRecord.detailsRef ?? null,
      })
      .select('id')
      .single();

    if (error || !inserted?.id) {
      const message = error?.message ?? 'Evidence write returned no persisted identity';
      this.log('error', 'Failed to persist evidence', { error: message });
      return this.done('retry', message);
    }

    this.log('info', 'Evidence persisted', {
      projectId,
      kind: evidenceRecord.kind,
      status: evidenceRecord.status,
      missionId: evidenceRecord.missionId,
      headSha,
    });

    if (evidenceRecord.missionId) {
      await enqueueReconcile(
        {
          projectId,
          controller: 'MissionController',
          resourceId: evidenceRecord.missionId,
          reason: 'dependency_changed',
          sourceEventId,
        },
        { availableAt: new Date(Date.now() + 3_000).toISOString() },
      );
    }

    // Local review candidate only: no external dispatch, paid review or authority grant.
    const proposal = buildCheckRemediationProposal(payload, { sourceEventId, evidenceId: inserted.id });
    return {
      status: 'converged',
      observedChanges: [{
        resourceType: 'check_run',
        resourceId: resourceId,
        field: 'conclusion',
        previousValue: null,
        newValue: conclusion,
      }],
      proposedActions: proposal ? [proposal] : [],
      evidenceIds: [inserted.id],
      requiresApproval: Boolean(proposal),
    };
  }

  private done(status: ReconcileResult['status'], message: string): ReconcileResult {
    return {
      status,
      observedChanges: [],
      proposedActions: [],
      evidenceIds: [],
      requiresApproval: false,
      message,
      ...(status === 'retry' ? { retryAfter: new Date(Date.now() + 10_000).toISOString() } : {}),
    };
  }
}
