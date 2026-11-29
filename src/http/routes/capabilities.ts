import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import {
  finalizeSharedReadOnlyCapabilityRun,
  prepareSharedReadOnlyCapabilityRun,
  SharedCapabilityRuntimeError,
} from '../../capabilities/sharedCapabilityRuntime.js';
import {
  observePublicWeb,
  normalizeFirecrawlObservation,
  PUBLIC_WEB_OBSERVATION_CAPABILITY,
  PUBLIC_WEB_OBSERVATION_CAPABILITY_ID,
  PublicWebObservationError,
  type PublicWebContinuityInput,
} from '../../capabilities/publicWebObservation.js';
import {
  resolveUltrathinkSharedReasoning,
  ULTRATHINK_SHARED_REASONING_CAPABILITY,
  ULTRATHINK_SHARED_REASONING_CAPABILITY_ID,
} from '../../capabilities/ultrathinkSharedReasoning.js';
import {
  VIDEO_GRAPHIC_RENDER_CAPABILITY,
  VIDEO_GRAPHIC_RENDER_CAPABILITY_ID,
} from '../../capabilities/videoGraphicRender.js';
import { localDocumentToMarkdownCapability } from '../../capabilities/localDocumentConversion.js';
import { capabilities } from '../../capabilities/workbenchRegistry.js';
import { runFirecrawlObservation } from '../../capabilities/firecrawlObservationRun.js';
import { firecrawlEventStore } from '../../capabilities/firecrawlEventStore.js';
import { enqueueReconcile } from '../../events/outbox.js';
import { supabase } from '../../lib/supabaseClient.js';
import { requireFounder, type FounderRequest } from '../middleware/requireFounder.js';
import { videoGraphicRenderCapabilityRouter } from './videoGraphicRenderCapability.js';

export const capabilitiesRouter = Router();

capabilitiesRouter.use(requireFounder);

const PROJECT_HEALTH_CAPABILITY_ID = 'project-health-refresh-v1';
const PROJECT_HEALTH_RESOURCE_PREFIX = `capability:${PROJECT_HEALTH_CAPABILITY_ID}:invocation:`;
const DYNAMIC_CAPABILITIES = new Map([
  [PROJECT_HEALTH_CAPABILITY_ID, { controller: 'ProjectController', resourcePrefix: PROJECT_HEALTH_RESOURCE_PREFIX }],
]);
const WORKBENCH_CAPABILITIES = Object.freeze([
  localDocumentToMarkdownCapability,
  ...capabilities,
  PUBLIC_WEB_OBSERVATION_CAPABILITY,
  ULTRATHINK_SHARED_REASONING_CAPABILITY,
  VIDEO_GRAPHIC_RENDER_CAPABILITY,
]);

function continuityValue(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized ? normalized.slice(0, 256) : null;
}

function publicWebErrorStatus(error: PublicWebObservationError): number {
  if (error.code === 'public_web_invalid_request') return 400;
  if (error.code === 'public_web_unavailable') return 503;
  return 502;
}

function sharedRuntimeErrorStatus(error: SharedCapabilityRuntimeError): number {
  return error.code === 'shared_runtime_invalid_request' ? 400 : 403;
}

function boundedIntent(body: Record<string, unknown>, operation: 'search' | 'fetch'): string {
  if (typeof body.intent === 'string' && body.intent.trim()) return body.intent.trim();
  return operation === 'search'
    ? 'Observe the requested public-web search through the bounded read-only capability.'
    : 'Observe the requested public URLs through the bounded read-only capability.';
}

function runUltrathinkReasoning(
  req: FounderRequest,
  res: Response,
  body: Record<string, unknown>,
) {
  try {
    const executionId = `ultrathink-reasoning:${randomUUID()}`;
    const result = resolveUltrathinkSharedReasoning({
      executionId,
      surface: body.surface,
      intent: typeof body.intent === 'string' ? body.intent : '',
      founder: req.founder,
      priorEvidenceFingerprint: continuityValue(body.priorEvidenceFingerprint),
      priorProofCookie: continuityValue(body.priorProofCookie),
    });

    return res.status(200).set('Cache-Control', 'no-store').json({
      run: {
        id: executionId,
        capabilityId: ULTRATHINK_SHARED_REASONING_CAPABILITY_ID,
        state: 'completed',
        authority: 'reason_only',
        consequence: 'READ',
        mutationAllowed: false,
        providerExecution: false,
        sharedRuntime: result.receipt,
        presentation: result.presentation,
      },
    });
  } catch (error) {
    if (error instanceof SharedCapabilityRuntimeError) {
      return res.status(sharedRuntimeErrorStatus(error)).set('Cache-Control', 'no-store').json({
        error: error.message,
        code: error.code,
      });
    }
    return res.status(500).set('Cache-Control', 'no-store').json({
      error: 'ULTRATHINK shared-runtime resolution failed.',
      code: 'shared_runtime_resolution_failure',
    });
  }
}

async function runPublicWebObservation(
  req: FounderRequest,
  res: Response,
  body: Record<string, unknown>,
) {
  try {
    const operation = typeof body.operation === 'string' ? body.operation.trim() : '';
    if (operation !== 'search' && operation !== 'fetch') {
      throw new PublicWebObservationError(
        'public_web_invalid_request',
        'Public-web observation operation must be search or fetch.',
      );
    }

    const executionId = `public-web-observation:${randomUUID()}`;
    const sharedInvocation = prepareSharedReadOnlyCapabilityRun({
      executionId,
      capabilityId: PUBLIC_WEB_OBSERVATION_CAPABILITY_ID,
      surface: body.surface,
      intent: boundedIntent(body, operation),
      founder: req.founder,
    });

    const continuity: PublicWebContinuityInput = {
      priorEvidenceFingerprint: continuityValue(body.priorEvidenceFingerprint),
      priorProofCookie: continuityValue(body.priorProofCookie),
    };
    if (body.provider !== undefined && body.provider !== 'exa' && body.provider !== 'firecrawl') {
      throw new PublicWebObservationError('public_web_invalid_request', 'Unknown observation provider.');
    }
    let observation;
    if (body.provider === 'firecrawl') {
      if (Object.keys(body).some(key => !['provider', 'operation', 'target', 'surface', 'intent', 'priorEvidenceFingerprint', 'priorProofCookie'].includes(key)) ||
        operation !== 'fetch' || body.urls !== undefined || body.query !== undefined ||
        typeof body.target !== 'string' || !['fcr','studio','truthweaverShop'].includes(body.target)) {
        throw new PublicWebObservationError('public_web_invalid_request', 'Firecrawl requires a fixed public target and fetch operation.');
      }
      const result = await runFirecrawlObservation(body.target, {
        env: process.env, store: firecrawlEventStore(supabase),
      });
      if (result.status === 'held') {
        const status = result.reason === 'DAILY_ATTEMPT_ALREADY_CLAIMED' ? 429
          : ['DISABLED','MISSING_SERVER_CREDENTIAL'].includes(result.reason) ? 503 : 502;
        return res.status(status).set('Cache-Control', 'no-store').json({
          code: 'firecrawl_observation_held', reason: result.reason,
        });
      }
      observation = normalizeFirecrawlObservation(result);
    } else {
      observation = await observePublicWeb({
        operation,
        query: typeof body.query === 'string' ? body.query : undefined,
        urls: Array.isArray(body.urls)
          ? body.urls.map((value) => typeof value === 'string' ? value : '')
          : undefined,
        continuity,
      });
    }
    const sharedResult = finalizeSharedReadOnlyCapabilityRun(sharedInvocation, observation);

    return res.status(200).set('Cache-Control', 'no-store').json({
      run: {
        id: executionId,
        capabilityId: PUBLIC_WEB_OBSERVATION_CAPABILITY_ID,
        state: 'completed',
        authority: 'read_only',
        consequence: 'READ',
        mutationAllowed: false,
        sharedRuntime: sharedResult.receipt,
        presentation: sharedResult.presentation,
        observation,
      },
    });
  } catch (error) {
    if (error instanceof SharedCapabilityRuntimeError) {
      return res.status(sharedRuntimeErrorStatus(error)).set('Cache-Control', 'no-store').json({
        error: error.message,
        code: error.code,
      });
    }
    if (error instanceof PublicWebObservationError) {
      return res.status(publicWebErrorStatus(error)).set('Cache-Control', 'no-store').json({
        error: error.message,
        code: error.code,
      });
    }
    return res.status(502).set('Cache-Control', 'no-store').json({
      error: 'Public-web observation failed.',
      code: 'public_web_upstream_failure',
    });
  }
}

capabilitiesRouter.get('/', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ capabilities: WORKBENCH_CAPABILITIES });
});

capabilitiesRouter.use(`/${VIDEO_GRAPHIC_RENDER_CAPABILITY_ID}`, videoGraphicRenderCapabilityRouter);

capabilitiesRouter.post('/:capabilityId/runs', async (req: FounderRequest, res) => {
  const capabilityId = req.params.capabilityId;
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};

  if (capabilityId === ULTRATHINK_SHARED_REASONING_CAPABILITY_ID) {
    return runUltrathinkReasoning(req, res, body);
  }

  if (capabilityId === PUBLIC_WEB_OBSERVATION_CAPABILITY_ID) {
    return runPublicWebObservation(req, res, body);
  }

  const runtime = DYNAMIC_CAPABILITIES.get(capabilityId);
  if (!runtime) {
    return res.status(404).json({ error: 'Capability does not have a dynamic runtime.' });
  }

  const projectSlug = typeof body.projectSlug === 'string' ? body.projectSlug.trim() : '';
  if (!projectSlug) {
    return res.status(400).json({ error: 'projectSlug is required' });
  }

  const { data: project, error: projectError } = await supabase
    .from('projects')
    .select('id, slug, status')
    .eq('slug', projectSlug)
    .maybeSingle();

  if (projectError) return res.status(500).json({ error: projectError.message });
  if (!project) return res.status(404).json({ error: `No project registered with slug "${projectSlug}"` });
  if (project.status !== 'active') {
    return res.status(409).json({ error: `Project "${projectSlug}" is ${project.status}; dynamic capability runs require an active project.` });
  }

  try {
    const invocationResourceId = `${runtime.resourcePrefix}${randomUUID()}`;
    const runId = await enqueueReconcile({
      projectId: String(project.id),
      controller: runtime.controller,
      resourceId: invocationResourceId,
      reason: 'founder_triggered',
    });

    return res.status(202).json({
      run: {
        id: runId,
        capabilityId,
        projectSlug,
        state: 'queued',
        authority: 'read_only',
      },
    });
  } catch (error) {
    return res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to enqueue dynamic capability run',
    });
  }
});

capabilitiesRouter.get('/runs/:runId', async (req: FounderRequest, res) => {
  const runId = req.params.runId;
  const { data: work, error: workError } = await supabase
    .from('controller_outbox')
    .select('id, project_id, controller, resource_id, reason, available_at, claimed_at, completed_at, attempt_count, last_error')
    .eq('id', runId)
    .maybeSingle();

  if (workError) return res.status(500).json({ error: workError.message });
  if (
    !work
    || work.controller !== 'ProjectController'
    || work.reason !== 'founder_triggered'
    || typeof work.resource_id !== 'string'
    || !work.resource_id.startsWith(PROJECT_HEALTH_RESOURCE_PREFIX)
  ) {
    return res.status(404).json({ error: 'Dynamic capability run not found' });
  }

  let state = work.completed_at
    ? work.last_error
      ? 'failed'
      : 'completed'
    : work.claimed_at
      ? 'running'
      : work.last_error
        ? 'retrying'
        : 'queued';

  let result = null;
  let observation = null;
  let observationState: 'matched' | 'superseded' | 'unavailable' | 'not_applicable' | null = null;

  if (state === 'completed') {
    const { data: runResult, error: runResultError } = await supabase
      .from('reconciliation_runs')
      .select('status, observed_changes, proposed_actions, requires_approval, message, started_at, completed_at')
      .eq('project_id', work.project_id)
      .eq('controller', work.controller)
      .eq('resource_id', work.resource_id)
      .order('completed_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (runResultError) return res.status(500).json({ error: runResultError.message });
    if (!runResult) {
      state = 'completed_unverified';
    } else {
      result = runResult;
      const observedChanges = Array.isArray(runResult.observed_changes) ? runResult.observed_changes : [];
      const commitChange = observedChanges.find((change: unknown) => {
        if (!change || typeof change !== 'object') return false;
        const record = change as Record<string, unknown>;
        return record.resourceType === 'repository'
          && record.field === 'commitSha'
          && typeof record.resourceId === 'string'
          && typeof record.newValue === 'string';
      }) as Record<string, unknown> | undefined;

      if (!commitChange) {
        observationState = 'not_applicable';
      } else {
        const expectedResourceId = String(commitChange.resourceId);
        const expectedCommitSha = String(commitChange.newValue);
        const { data: currentObservation, error: observationError } = await supabase
          .from('provider_observations')
          .select('provider, resource_id, observed_state, observed_at')
          .eq('project_id', work.project_id)
          .eq('resource_type', 'repository')
          .eq('resource_id', expectedResourceId)
          .maybeSingle();

        if (observationError) return res.status(500).json({ error: observationError.message });
        if (!currentObservation) {
          observationState = 'unavailable';
        } else {
          const observedState = currentObservation.observed_state;
          const observedCommitSha = observedState && typeof observedState === 'object'
            ? (observedState as Record<string, unknown>).commitSha
            : null;
          if (observedCommitSha === expectedCommitSha) {
            observation = currentObservation;
            observationState = 'matched';
          } else {
            observationState = 'superseded';
          }
        }
      }
    }
  }

  res.set('Cache-Control', 'no-store');
  return res.json({
    run: {
      id: work.id,
      capabilityId: PROJECT_HEALTH_CAPABILITY_ID,
      state,
      attemptCount: Number(work.attempt_count ?? 0),
      hasRetryError: Boolean(work.last_error),
      queuedAt: work.available_at,
      claimedAt: work.claimed_at ?? null,
      completedAt: work.completed_at ?? null,
      result,
      observation,
      observationState,
    },
  });
});
