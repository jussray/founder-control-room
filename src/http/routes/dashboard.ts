import { collectOperations, makeReaders } from '../../operations/operationsSnapshot.js';
/**
 * Founder dashboard — read model + manual-analysis trigger.
 *
 * This is the founder-gated equivalent of a "task board" and "activity
 * feed": it reads the existing `missions` and `project_events` tables
 * rather than introducing a parallel schema. Every route sits behind
 * `requireFounder` (session + allowlist), matching every other route in
 * this server. There is no unauthenticated execution path here — manual
 * analysis reuses the existing `ProjectController` reconcile loop, the
 * same one event-triggered webhooks and the scheduler already use.
 */

import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { supabase } from '../../lib/supabaseClient.js';
import { requireFounder, type FounderRequest } from '../middleware/requireFounder.js';
import { ProjectController } from '../../controllers/ProjectController.js';
import {
  buildProofEngineSnapshot,
  type ProofSignal,
  type ProofStatus,
} from '../../proof-engine/readiness.js';
import {
  readSyncPartyGrowthOutcome,
  resolveSyncPartyGrowthRuntimeConfig,
} from '../../lib/syncPartyGrowthOutcome.js';
import { truthConsoleRouter } from './truthConsole.js';
import { summarizeJussPayObservations } from '../../fcrCommerce/jusspayObservationSummary.js';
import { readProgressScope, summarizePortfolioProgress } from '../../lib/portfolioProgress.js';

export const dashboardRouter = Router();
dashboardRouter.use(requireFounder);
 
// Read-only messages for the authenticated founder. The queue remains the
// existing service-role-only editorial staging table, never a publish grant.
dashboardRouter.get('/signalloop-review-inbox', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const { data, error } = await supabase.from('content_queue')
      .select('id,platform,caption,status,status_note,updated_at')
      .eq('project', 'signal-loop').eq('status', 'DRAFT')
      .order('updated_at', { ascending: false }).limit(50);
    if (error || !Array.isArray(data)) {
      return res.status(503).json({ error: 'SignalLoop review inbox unavailable' });
    }
    return res.json({ schema: 'fcr/signalloop-review-inbox@1', items: data,
      publication: 'not-authorized' });
  } catch {
    return res.status(503).json({ error: 'SignalLoop review inbox unavailable' });
  }
});


// On-demand founder-only provider reads. Never treat an unavailable source as zero.
dashboardRouter.get('/operations', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.json(await collectOperations(makeReaders(process.env, fetch, async () => {
    const { data, error } = await supabase.rpc('stripe_sync_witness_v1');
    if (error) throw new Error('Stripe witness unavailable');
    return data;
  })));
});

// Aggregate only: no repository names, IDs, scans, customer data or authority enter the browser.
dashboardRouter.get('/portfolio-progress', async (_req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const unavailable = () => res.status(503).json({ schema:'fcr/portfolio-progress@2', state:'unavailable', releaseAuthority:false });
  try {
    const projects = await supabase.from('projects')
      .select('id,repo_provider,repo_identifier,verification_cadence_minutes', {count:'exact'})
      .eq('verification_enabled', true).eq('repo_provider','github').limit(1000);
    if (projects.error) return unavailable();
    const scope = readProgressScope(projects.data, projects.count);
    if (!scope.size) return res.json(summarizePortfolioProgress(scope, [], 0));
    const receipts = await supabase.from('repository_verification_runs')
      .select('project_id,repository_provider,repository_identifier,source,delivery_id,branch,commit_sha,manifest_hash,overall_status,signature_verified,runner,scanned_at,received_at', {count:'exact'})
      .in('project_id', [...scope.keys()]).order('received_at', {ascending:false}).limit(1000);
    if (receipts.error) return unavailable();
    return res.json(summarizePortfolioProgress(scope, receipts.data, receipts.count));
  } catch { return unavailable(); }
});


/** Founder-only live Juss Daily; reuse existing provider readers and receipt storage. */
dashboardRouter.get('/juss-daily', (_req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  return res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Juss Daily · Live evidence</title><link rel="stylesheet" href="/control-room/styles.css"></head><body><main class="dashboard-shell"><header class="panel"><a href="/control-room/">Founder Control Room</a><h1>Juss Daily · Live evidence</h1><p>Authorized provider observations and recorded history, refreshed in this view. Historical receipts are not current release proof. Credentials stay server-side.</p><button id="daily-refresh" type="button">Refresh now</button><p id="daily-status" role="status">Reading authorized sources…</p></header><div id="daily-evidence" aria-live="polite"></div><section class="panel"><h2>Project email</h2><p>Project-mail connector not yet wired to this view. No inbox contents retrieved. Configure an explicitly authorized project scope before enabling it.</p><p>No merge, deployment, payment, or other execution authority is granted by this page.</p></section></main><script type="module" src="/control-room/juss-daily.js"></script></body></html>`);
});

dashboardRouter.get('/juss-daily/history', async (_req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const unavailable = () => res.status(503).json({schema:'fcr/juss-daily-history@1',state:'unavailable',releaseAuthority:false});
  try {
    const projects = await supabase.from('projects').select('id,repo_provider,repo_identifier,verification_cadence_minutes',{count:'exact'})
      .eq('verification_enabled',true).eq('repo_provider','github').limit(1000);
    if(projects.error) return unavailable();
    const scope = readProgressScope(projects.data,projects.count);
    if(!scope.size) return res.json({schema:'fcr/juss-daily-history@1',state:'recorded',observedAt:new Date().toISOString(),items:[],complete:true,releaseAuthority:false});
    const result = await supabase.from('repository_verification_runs')
      .select('project_id,repository_provider,repository_identifier,source,branch,commit_sha,overall_status,signature_verified,scanned_at,received_at',{count:'exact'})
      .in('project_id',[...scope.keys()]).order('received_at',{ascending:false}).limit(100);
    if(result.error||!Array.isArray(result.data)||typeof result.count!=='number'||result.count<result.data.length) return unavailable();
    if(result.data.some(row=>row.repository_provider!=='github'||typeof row.repository_identifier!=='string'||scope.get(row.project_id)?.identifier!==row.repository_identifier.toLowerCase())) return unavailable();
    return res.json({schema:'fcr/juss-daily-history@1',state:'recorded',observedAt:new Date().toISOString(),scope:'registered verification-enabled repositories; latest 100 stored receipts',items:result.data.map(row=>({repository:row.repository_identifier,source:row.source,branch:row.branch,commitSha:row.commit_sha,recordedStatus:row.overall_status,signatureRecorded:row.signature_verified,scannedAt:row.scanned_at,receivedAt:row.received_at})),complete:result.count===result.data.length,totalRecorded:result.count,releaseAuthority:false});
  } catch { return unavailable(); }
});

const TASKS_LIMIT = 200;
const ACTIVITY_LIMIT = 100;
const PROOF_EVENT_LIMIT = 200;

async function auditEvent(
  projectId: string,
  eventType: string,
  metadata: Record<string, unknown>,
  severity: 'info' | 'warning' | 'error' = 'info',
) {
  await supabase.from('project_events').insert({
    project_id: projectId,
    source_event_id: randomUUID(),
    event_type: eventType,
    severity,
    screen: 'control-room-dashboard',
    metadata,
  });
}

/** Attach {slug, name} from `projects` to rows that carry a project_id, without relying on PostgREST embedding. */
async function withProjectLabels<T extends { project_id: string }>(
  rows: T[],
): Promise<Array<T & { project: { slug: string; name: string } | null }>> {
  const projectIds = [...new Set(rows.map((row) => row.project_id))];
  if (projectIds.length === 0) return rows.map((row) => ({ ...row, project: null }));

  const { data: projects } = await supabase
    .from('projects')
    .select('id, slug, name')
    .in('id', projectIds);

  const bySlug = new Map((projects ?? []).map((project) => [project.id, { slug: project.slug, name: project.name }]));
  return rows.map((row) => ({ ...row, project: bySlug.get(row.project_id) ?? null }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readProofSignal(metadata: unknown): ProofSignal | null {
  if (!isRecord(metadata)) return null;
  const provider = metadata.provider;
  const status = metadata.status;
  const label = metadata.label;
  const evidence = metadata.evidence;

  if (!['github', 'supabase', 'cloudflare', 'playwright', 'legal', 'atlassian'].includes(String(provider))) return null;
  if (!['verified', 'warning', 'blocked', 'unknown'].includes(String(status))) return null;
  if (typeof label !== 'string' || !label.trim()) return null;

  return {
    id: typeof metadata.id === 'string' && metadata.id.trim()
      ? metadata.id
      : `${String(provider)}:${label}`,
    provider: provider as ProofSignal['provider'],
    label: label.trim(),
    status: status as ProofStatus,
    evidence: Array.isArray(evidence)
      ? evidence.filter((item): item is string => typeof item === 'string')
      : [],
    checkedAt: typeof metadata.checkedAt === 'string' ? metadata.checkedAt : null,
  };
}

// ─── GET /dashboard/tasks ────────────────────────────────────────────────────
/** Founder task board — reads `missions`, the existing issues/PR-equivalent table. */
dashboardRouter.get('/tasks', async (req: FounderRequest, res) => {
  const { data: missions, error } = await supabase
    .from('missions')
    .select('id, project_id, title, description, status, risk_level, builder_agent, reviewer_agent, created_at, updated_at')
    .order('updated_at', { ascending: false })
    .limit(TASKS_LIMIT);

  if (error) return res.status(500).json({ error: error.message });

  const tasks = await withProjectLabels(missions ?? []);

  return res.json({ tasks });
});

// ─── GET /dashboard/activity ─────────────────────────────────────────────────
/** Founder activity feed — reads `project_events`, the existing curated/sanitized event log. */
dashboardRouter.get('/activity', async (req: FounderRequest, res) => {
  const { data: events, error } = await supabase
    .from('project_events')
    .select('id, project_id, event_type, severity, screen, metadata, created_at')
    .order('created_at', { ascending: false })
    .limit(ACTIVITY_LIMIT);

  if (error) return res.status(500).json({ error: error.message });

  const activity = await withProjectLabels(events ?? []);

  return res.json({ activity });
});

// ─── GET /dashboard/proof-engine ─────────────────────────────────────────────
/**
 * Founder-only launch readiness read model.
 *
 * Provider adapters publish sanitized `proof_signal` events into the existing
 * project event stream. This route selects the newest signal per provider and
 * label, then computes readiness without inventing a second evidence store.
 */
dashboardRouter.get('/proof-engine', async (req: FounderRequest, res) => {
  const projectSlug = typeof req.query.projectSlug === 'string' ? req.query.projectSlug.trim() : '';
  if (!projectSlug) return res.status(400).json({ error: 'projectSlug is required' });

  const { data: project, error: projectError } = await supabase
    .from('projects')
    .select('id, slug, name')
    .eq('slug', projectSlug)
    .maybeSingle();

  if (projectError) return res.status(500).json({ error: projectError.message });
  if (!project) return res.status(404).json({ error: `No project registered with slug "${projectSlug}"` });

  const { data: events, error } = await supabase
    .from('project_events')
    .select('metadata, created_at')
    .eq('project_id', project.id)
    .eq('event_type', 'proof_signal')
    .order('created_at', { ascending: false })
    .limit(PROOF_EVENT_LIMIT);

  if (error) return res.status(500).json({ error: error.message });

  const newest = new Map<string, ProofSignal>();
  for (const event of events ?? []) {
    const signal = readProofSignal(event.metadata);
    if (!signal) continue;
    const key = ['sekret-bip', 'founder-control-room'].includes(project.slug) ? `${signal.provider}:${signal.id}` : `${signal.provider}:${signal.label}`;
    if (!newest.has(key)) {
      // An event's ingestion timestamp is not a verifier readback timestamp.
      // Preserve missing verification time so the proof engine fails closed.
      newest.set(key, signal);
    }
  }

  return res.json({
    project: { slug: project.slug, name: project.name },
    snapshot: buildProofEngineSnapshot(project.slug, [...newest.values()]),
  });
});

// ─── GET /dashboard/sync-party-growth ───────────────────────────────────────
/**
 * Founder-only, observation-only read of SYNC's first-party growth ledger.
 *
 * The read key remains provider-held. Each successful snapshot is bracketed by
 * two SYNC /api/version reads so a stable URL cannot silently donate identity
 * across a moving runtime. Product-native event counts are returned as-is;
 * this route does not manufacture signups, returning users, referrals, or
 * revenue semantics from room/rematch events.
 */
dashboardRouter.get('/sync-party-growth', async (req: FounderRequest, res) => {
  const campaign = typeof req.query.campaign === 'string' ? req.query.campaign.trim() : '';
  if (!campaign) return res.status(400).json({ error: 'campaign is required' });

  const outcome = await readSyncPartyGrowthOutcome({
    campaignId: campaign,
    config: resolveSyncPartyGrowthRuntimeConfig(process.env),
  });

  res.setHeader('Cache-Control', 'no-store');
  if (outcome.status === 'UNKNOWN') {
    const status = outcome.reason === 'INVALID_CAMPAIGN' ? 400 : 503;
    return res.status(status).json({ project: 'sync-party-game', outcome });
  }

  return res.status(200).json({ project: 'sync-party-game', outcome });
});

const COSTS_LIMIT = 1000;

// ─── GET /dashboard/costs ─────────────────────────────────────────────────────
/**
 * Analytics — reads `agent_costs`, rolling it up by project and by agent.
 * This is a read/aggregation surface only; nothing in the Control Room
 * writes agent_costs through the founder-facing API — those rows come from
 * the provider adapters that actually spend tokens, same as agent_runs.
 */
dashboardRouter.get('/costs', async (req: FounderRequest, res) => {
  const { data: rows, error } = await supabase
    .from('agent_costs')
    .select('id, project_id, mission_id, agent_name, provider, model, input_tokens, output_tokens, cost_usd, created_at')
    .order('created_at', { ascending: false })
    .limit(COSTS_LIMIT);

  if (error) return res.status(500).json({ error: error.message });

  const costs = await withProjectLabels(rows ?? []);

  const totalUsd = costs.reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0);

  const byAgent = new Map<string, { agentName: string; provider: string | null; costUsd: number; inputTokens: number; outputTokens: number }>();
  for (const row of costs) {
    const key = row.agent_name;
    const bucket = byAgent.get(key) ?? { agentName: row.agent_name, provider: row.provider, costUsd: 0, inputTokens: 0, outputTokens: 0 };
    bucket.costUsd += Number(row.cost_usd ?? 0);
    bucket.inputTokens += Number(row.input_tokens ?? 0);
    bucket.outputTokens += Number(row.output_tokens ?? 0);
    byAgent.set(key, bucket);
  }

  return res.json({
    totalUsd,
    byAgent: [...byAgent.values()].sort((a, b) => b.costUsd - a.costUsd),
    costs,
  });
});

// ─── POST /dashboard/manual-analysis ─────────────────────────────────────────
/**
 * Founder-triggered on-demand resync of one project's observed state.
 * Reuses ProjectController — the same reconcile loop periodic resync and
 * GitHub webhooks already drive — rather than a second execution path.
 * Runs synchronously so the founder gets an immediate result, same as
 * POST /l99/gate/:gateId and POST /approvals/:missionId/run-proof-gate.
 */
dashboardRouter.post('/manual-analysis', async (req: FounderRequest, res) => {
  const projectSlug = typeof req.body?.projectSlug === 'string' ? req.body.projectSlug.trim() : '';
  if (!projectSlug) {
    return res.status(400).json({ error: 'projectSlug is required' });
  }

  const { data: project, error: projectError } = await supabase
    .from('projects')
    .select('id, slug, name')
    .eq('slug', projectSlug)
    .maybeSingle();

  if (projectError) return res.status(500).json({ error: projectError.message });
  if (!project) return res.status(404).json({ error: `No project registered with slug "${projectSlug}"` });

  const controller = new ProjectController();
  const result = await controller.run({
    projectId: project.id,
    controller: 'ProjectController',
    reason: 'founder_triggered',
  });

  await auditEvent(
    project.id,
    'manual_analysis_triggered',
    {
      route: 'POST /dashboard/manual-analysis',
      triggered_by: req.founder?.email,
      status: result.status,
    },
    result.status === 'blocked' ? 'warning' : 'info',
  );

  const status = result.status === 'converged' ? 200 : result.status === 'retry' ? 202 : 422;
  return res.status(status).json({ project: { slug: project.slug, name: project.name }, result });
});

// Seven-screen truth console: founder-authenticated and backed by the existing
// evidence/reconciliation/truth/continuity spine rather than a parallel proof system.
dashboardRouter.use('/truth', truthConsoleRouter);

// Founder-only, read-only bounded ledger summary. This is not Stripe settlement.
dashboardRouter.get('/jusspay-observations', async (_req: FounderRequest, res) => {
  res.set('Cache-Control','no-store');
  const unavailable=()=>res.status(503).json({state:'unavailable',error:'receipt_ledger_unavailable'});
  try {
    const {data:project,error:projectError}=await supabase.from('projects').select('id').eq('slug','jusspay').eq('status','active').maybeSingle();
    if(projectError||!project?.id)return unavailable();
    const {data,count,error}=await supabase.from('provider_events').select('payload',{count:'exact'})
      .eq('project_id',project.id).eq('provider','system').eq('event_type','jusspay_commerce_receipt')
      .eq('processing_status','processed').order('received_at',{ascending:false}).order('id',{ascending:false}).limit(500);
    if(error||!Array.isArray(data)||typeof count!=='number')return unavailable();
    return res.json(summarizeJussPayObservations(data.map(row=>row.payload),count));
  }catch{return unavailable();}
});
