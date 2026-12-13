import { supabase } from '../lib/supabaseClient.js';
import { providerForProject } from '../providers/providerFactory.js';
import type { ReconcileRequest, ReconcileResult } from '../reconciliation/types.js';
import { summarizeWorkflowAttempt } from '../services/workflowAttemptObservation.js';
import { BaseController } from './base.js';

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function blocked(message: string): ReconcileResult {
  return { status: 'blocked', observedChanges: [], proposedActions: [], evidenceIds: [], requiresApproval: false, message };
}

function retry(message: string): ReconcileResult {
  return { status: 'retry', observedChanges: [], proposedActions: [], evidenceIds: [], requiresApproval: false, retryAfter: new Date(Date.now() + 5 * 60_000).toISOString(), message };
}

export class WorkflowRunEvidenceController extends BaseController {
  readonly name = 'WorkflowRunEvidenceController';

  protected async reconcile(req: ReconcileRequest): Promise<ReconcileResult> {
    if (!req.sourceEventId) return blocked('Exact workflow-attempt evidence requires a source provider event');

    const { data: event, error: eventError } = await supabase
      .from('provider_events')
      .select('id,provider,event_type,project_id,payload')
      .eq('id', req.sourceEventId)
      .eq('project_id', req.projectId)
      .maybeSingle();
    if (eventError) return retry(`Workflow provider event lookup failed: ${eventError.message}`);
    if (!event || event.provider !== 'github' || event.event_type !== 'workflow_run') {
      return blocked('Exact workflow-attempt evidence requires an authenticated GitHub workflow_run event');
    }

    const payload = asRecord(event.payload);
    const repository = asRecord(payload?.repository);
    const run = asRecord(payload?.workflow_run);
    const repositoryName = text(repository?.full_name);
    const runId = positiveInteger(run?.id);
    const runAttempt = positiveInteger(run?.run_attempt);
    const webhookSha = text(run?.head_sha)?.toLowerCase() ?? null;
    const action = text(payload?.action);
    const runStatus = text(run?.status);

    if (action !== 'completed' || runStatus !== 'completed') {
      return {
        status: 'converged', observedChanges: [], proposedActions: [], evidenceIds: [], requiresApproval: false,
        message: 'Workflow run is not a completed attempt; no failure classification was recorded',
      };
    }
    if (!repositoryName || !runId || !runAttempt || !webhookSha) {
      return blocked('Sanitized workflow_run event is missing exact repository, run, attempt, or head SHA identity');
    }

    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('id,slug,repo_provider,repo_identifier,status')
      .eq('id', req.projectId)
      .maybeSingle();
    if (projectError) return retry(`Workflow project lookup failed: ${projectError.message}`);
    if (!project || project.status !== 'active' || !project.repo_identifier) {
      return blocked('Workflow project is unavailable or has no active repository connection');
    }
    if (project.repo_identifier !== repositoryName) {
      return blocked('Webhook repository does not match the registered Control Room repository');
    }

    const provider = providerForProject({
      repo_provider: project.repo_provider,
      slug: project.slug,
      repo_identifier: project.repo_identifier,
    });
    if (!provider.readWorkflowAttempt) {
      return blocked('Repository provider cannot supply exact workflow-attempt evidence');
    }

    let attempt;
    try {
      attempt = await provider.readWorkflowAttempt(project.slug, String(runId), runAttempt);
    } catch (error) {
      return retry(`Exact workflow-attempt read failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    if (
      attempt.runId !== String(runId)
      || attempt.runAttempt !== runAttempt
      || attempt.headSha.toLowerCase() !== webhookSha
    ) {
      return blocked('Provider workflow-attempt evidence does not match webhook run, attempt, or head SHA');
    }

    const summary = summarizeWorkflowAttempt(attempt);
    const observedAt = new Date().toISOString();
    const resourceId = `${repositoryName}:${runId}:${runAttempt}`;
    const observedState = {
      repository: repositoryName,
      runId: attempt.runId,
      runAttempt: attempt.runAttempt,
      workflowName: attempt.name,
      event: attempt.event,
      status: attempt.status,
      conclusion: attempt.conclusion,
      headSha: attempt.headSha,
      headBranch: attempt.headBranch,
      jobEvidenceComplete: attempt.jobEvidenceComplete,
      jobs: attempt.jobs,
      classification: summary.classification,
      counts: {
        jobs: summary.jobCount,
        failedJobs: summary.failedJobCount,
        skippedJobs: summary.skippedJobCount,
        executedSteps: summary.executedStepCount,
        zeroStepFailedJobs: summary.zeroStepFailedJobCount,
      },
      observedAt,
    };

    const { error: observationError } = await supabase
      .from('provider_observations')
      .upsert({
        project_id: req.projectId,
        provider: 'github',
        resource_type: 'workflow_attempt',
        resource_id: resourceId,
        observed_state: observedState,
        observed_at: observedAt,
        source_event_id: req.sourceEventId,
      }, { onConflict: 'project_id,provider,resource_type,resource_id' });
    if (observationError) return retry(`Workflow-attempt observation persistence failed: ${observationError.message}`);

    const severity = summary.classification === 'executed_failure' || summary.classification === 'zero_step_failure'
      ? 'error'
      : summary.classification === 'interrupted' || summary.classification === 'unknown'
        ? 'warning'
        : 'info';
    const sourceEventId = `github:workflow_attempt:${runId}:${runAttempt}:${webhookSha}`;
    const { error: eventWriteError } = await supabase
      .from('project_events')
      .upsert({
        project_id: req.projectId,
        source_event_id: sourceEventId,
        event_type: 'workflow_attempt_observed',
        severity,
        provider: 'github',
        decision: summary.classification,
        metadata: {
          repository: repositoryName,
          workflow: attempt.name,
          run_id: runId,
          run_attempt: runAttempt,
          head_sha: webhookSha,
          job_evidence_complete: summary.completeEvidence,
          job_count: summary.jobCount,
          failed_job_count: summary.failedJobCount,
          skipped_job_count: summary.skippedJobCount,
          executed_step_count: summary.executedStepCount,
          zero_step_failed_job_count: summary.zeroStepFailedJobCount,
          repair_authorized: false,
          retry_authorized: false,
          merge_authorized: false,
          deploy_authorized: false,
        },
      }, { onConflict: 'project_id,source_event_id' });
    if (eventWriteError) return retry(`Workflow-attempt audit persistence failed: ${eventWriteError.message}`);

    const status: ReconcileResult['status'] = summary.classification === 'unknown'
      ? 'blocked'
      : summary.classification === 'success' || summary.classification === 'conditional'
        ? 'converged'
        : 'drifted';

    return {
      status,
      observedChanges: [{
        resourceType: 'workflow_attempt',
        resourceId,
        field: 'classification',
        previousValue: null,
        newValue: summary.classification,
      }],
      proposedActions: [],
      evidenceIds: [],
      requiresApproval: false,
      message: `Observed exact workflow attempt ${runId}/${runAttempt}: ${summary.classification}; repair authority remains separate`,
    };
  }
}
