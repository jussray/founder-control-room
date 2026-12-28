import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { supabase } from '../../lib/supabaseClient.js';
import { requireFounder, requireInteractiveFounder, type FounderRequest } from '../middleware/requireFounder.js';
import { founderPushConfig, notificationOwnerId } from '../../services/founderNotificationDelivery.js';
import { normalizePushSubscription, sealSubscription, subscriptionFingerprint, unsealSubscription, sendWebPush } from '../../services/webPushTransport.js';

const requireNotificationOwner: RequestHandler = (req: FounderRequest,res,next) => {
  const owner = notificationOwnerId();
  if (!owner) { res.status(503).json({ error: 'notification_owner_unconfigured' }); return; }
  if (req.founder?.userId.toLowerCase() !== owner) { res.status(403).json({ error: 'notification_owner_required' }); return; }
  next();
};

// One shared per-client process-local budget, before any authorization or provider call.
const notificationRateLimit = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false });
export const founderNotificationsRouter = Router();
founderNotificationsRouter.use((_req,res,next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  next();
});

founderNotificationsRouter.get('/config', notificationRateLimit, requireFounder, requireNotificationOwner, async (_req,res) => {
  try {
    const config = founderPushConfig();
    return res.json({ enabled: Boolean(config), publicKey: config?.publicKey ?? null });
  } catch { return res.status(503).json({ error: 'push_configuration_unavailable' }); }
});

// The founder workspace is seeded by 20260911050000_workspace_tenant_foundation.sql.
// Never aggregate customer workspace rows with the platform owner's private glance.
const PLATFORM_FOUNDER_WORKSPACE = '00000000-0000-0000-0000-000000000001';
const GLANCE_MISSION_STATES = new Set(['proposed','sandboxed','in_review','approved','integrated','deployed','rejected','rolled_back']);
const GLANCE_EVENT_KINDS = new Set(['workflow_passed','workflow_failed','workflow_recovered','pull_request_merged','deployment_succeeded']);
function glanceScopedRow(value: unknown): Record<string,unknown> {
  if (!value || typeof value!=='object' || Array.isArray(value)) throw Error('glance_scope_unverified');
  const row=value as Record<string,unknown>, project=row.projects;
  if (!project || typeof project!=='object' || Array.isArray(project) || (project as Record<string,unknown>).workspace_id!==PLATFORM_FOUNDER_WORKSPACE)
    throw Error('glance_scope_unverified');
  return row;
}
async function platformFounderMembership(req: FounderRequest): Promise<boolean> {
  const {data: membership,error}=await supabase.from('founder_users').select('workspace_id,account_role')
    .eq('user_id',req.founder!.userId).eq('email',req.founder!.email).maybeSingle();
  if (error) throw Error('founder_workspace_unavailable');
  return Boolean(membership && membership.account_role==='platform_owner' && membership.workspace_id===PLATFORM_FOUNDER_WORKSPACE);
}
const FEED_EVENT_FIELDS='id,created_at,contract:metadata->>contract,kind:metadata->intent->>kind,key:metadata->intent->>key,repository:metadata->intent->>repository,commit_sha:metadata->intent->>commitSha,branch:metadata->intent->>branch,environment:metadata->intent->>environment,event_at:metadata->intent->>occurredAt,evidence_url:metadata->intent->>evidenceUrl,workflow_name:metadata->intent->>workflowName,recovery_url:metadata->intent->>recoveryEvidenceUrl,projects!inner(workspace_id)';
const safeText=(value:unknown)=>typeof value==='string' && value.length>0 && value.length<=512 && !/[\x00-\x1f\x7f]/.test(value) ? value : undefined;
const validTimestamp=(value:unknown):value is string=>typeof value==='string' && Number.isFinite(Date.parse(value));
function feedEvidence(value:unknown, repository:string): string | undefined {
  if (typeof value!=='string' || value.length>1024) return undefined;
  try { const url=new URL(value);return url.protocol==='https:' && url.hostname==='github.com' && !url.port && !url.username && !url.password && !url.search && !url.hash && url.pathname.toLowerCase().startsWith('/'+repository.toLowerCase()+'/') ? url.href : undefined; }
  catch { return undefined; }
}
function feedEvent(value:unknown) {
  const row=glanceScopedRow(value), repository=safeText(row.repository), kind=safeText(row.kind), key=safeText(row.key);
  const commitSha=safeText(row.commit_sha), id=safeText(row.id);
  if (row.contract!=='fcr/founder-notification@v1' || !kind || !GLANCE_EVENT_KINDS.has(kind) || !repository || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) || repository.split('/').some(part=>part==='.'||part==='..') ||
    !key || !key.startsWith('github:'+repository.toLowerCase()+':') || !commitSha || !/^[a-f0-9]{40}$/i.test(commitSha) || /^0{40}$/.test(commitSha) || !id || !validTimestamp(row.created_at) || !validTimestamp(row.event_at)) throw Error('feed_scope_unverified');
  const evidenceUrl=feedEvidence(row.evidence_url,repository);
  if (!evidenceUrl) throw Error('feed_scope_unverified');
  const recoveryEvidenceUrl=feedEvidence(row.recovery_url,repository);
  if (kind==='workflow_recovered' && !recoveryEvidenceUrl) throw Error('feed_scope_unverified');
  return {id,occurredAt:row.created_at,intent:{key,kind,repository,commitSha,occurredAt:row.event_at,evidenceUrl,
    branch:safeText(row.branch),environment:safeText(row.environment),workflowName:safeText(row.workflow_name),recoveryEvidenceUrl}};
}
founderNotificationsRouter.get('/feed', notificationRateLimit, requireFounder, requireNotificationOwner, async (req: FounderRequest,res) => {
  try {
    if (!(await platformFounderMembership(req))) return res.status(403).json({error:'founder_feed_workspace_required'});
    const { data, error } = await supabase.from('project_events')
      .select(FEED_EVENT_FIELDS).eq('event_type','founder_notification_intent').eq('projects.workspace_id',PLATFORM_FOUNDER_WORKSPACE)
      .order('created_at',{ascending:false}).limit(50);
    if (error || !Array.isArray(data) || data.length>50) throw Error('feed_unavailable');
    const events=data.map(feedEvent);
    const config=founderPushConfig();
    if (!config) return res.json({events,pushEnabled:false,deliveries:[]});
    const { data: devices, error: devicesError }=await supabase.from('founder_notification_subscriptions')
      .select('id,user_id').eq('user_id',req.founder!.userId);
    if (devicesError||!Array.isArray(devices)||devices.some(row=>row.user_id!==req.founder!.userId||!safeText(row.id))) throw Error('devices_unavailable');
    const ids=devices.map(row=>row.id), eventIds=events.map(row=>row.id);
    let deliveries: unknown[]=[];
    if(ids.length&&eventIds.length){
      const result=await supabase.from('founder_notification_deliveries')
        .select('subscription_id,event_id,state,provider_accepted_at,attempt_count').in('subscription_id',ids).in('event_id',eventIds).limit(500);
      if(result.error||!Array.isArray(result.data)||result.data.length>500||result.data.some(row=>!ids.includes(row.subscription_id)||!eventIds.includes(row.event_id)||!['pending','sending','retry','provider_accepted','failed','unknown'].includes(row.state)||!Number.isInteger(row.attempt_count)||row.attempt_count<0||row.attempt_count>3||(row.state==='provider_accepted' ? row.attempt_count<1||!validTimestamp(row.provider_accepted_at) : row.provider_accepted_at!==null))) throw Error('deliveries_unavailable');
      deliveries=result.data.map(row=>({event_id:row.event_id,state:row.state,provider_accepted_at:row.provider_accepted_at,attempt_count:row.attempt_count}));
    }
    return res.json({events,pushEnabled:true,deliveries});
  } catch { return res.status(503).json({error:'notification_feed_unavailable'}); }
});

founderNotificationsRouter.get('/glance', notificationRateLimit, requireFounder, requireNotificationOwner, async (req: FounderRequest,res) => {
  try {
    if (!(await platformFounderMembership(req))) return res.status(403).json({error:'founder_glance_workspace_required'});
    const [missions, notifications] = await Promise.all([
      supabase.from('missions').select('status,projects!inner(workspace_id)').eq('projects.workspace_id',PLATFORM_FOUNDER_WORKSPACE)
        .order('updated_at',{ascending:false}).limit(200),
      supabase.from('project_events').select('contract:metadata->>contract,kind:metadata->intent->>kind,projects!inner(workspace_id)')
        .eq('event_type','founder_notification_intent').eq('projects.workspace_id',PLATFORM_FOUNDER_WORKSPACE)
        .order('created_at',{ascending:false}).limit(50),
    ]);
    if (missions.error || notifications.error || !Array.isArray(missions.data) || !Array.isArray(notifications.data)) throw Error('glance_unavailable');
    // Verify the selected relationship independently of the service-role query filter.
    // Missing, foreign or malformed rows deny the entire observation, never just hide leakage.
    if (missions.data.length>200 || notifications.data.length>50) throw Error('glance_scope_unverified');
    const missionRows=missions.data.map(glanceScopedRow), notificationRows=notifications.data.map(glanceScopedRow);
    if (missionRows.some(row=>typeof row.status!=='string' || !GLANCE_MISSION_STATES.has(row.status)) ||
      notificationRows.some(row=>row.contract!=='fcr/founder-notification@v1' || typeof row.kind!=='string' || !GLANCE_EVENT_KINDS.has(row.kind)))
      throw Error('glance_scope_unverified');
    const countMission = (status: string) => missionRows.filter(row => row.status === status).length;
    const countEvent = (kind: string) => notificationRows.filter(row => row.kind === kind).length;
    return res.json({ schema:'fcr/founder-glance@1', observedAt:new Date().toISOString(),
      missions:{ observed:missionRows.length, inReview:countMission('in_review'), deployed:countMission('deployed'), limit:200 },
      ci:{ observed:notificationRows.length, passed:countEvent('workflow_passed'), failed:countEvent('workflow_failed'), recovered:countEvent('workflow_recovered'), limit:50 },
      business:'unavailable', releaseAuthority:false });
  } catch { return res.status(503).json({error:'founder_glance_unavailable'}); }
});

founderNotificationsRouter.post('/subscribe', notificationRateLimit, requireInteractiveFounder, requireNotificationOwner, async (req: FounderRequest,res) => {
  let subscription;
  try { subscription = normalizePushSubscription(req.body); }
  catch { return res.status(400).json({error:'invalid_push_subscription'}); }
  try {
    const config = founderPushConfig();
    if (!config) return res.status(503).json({error:'push_disabled'});
    const userId = req.founder!.userId;
    const fingerprint = subscriptionFingerprint(subscription.endpoint);
    const { data: existing, error } = await supabase.from('founder_notification_subscriptions')
      .select('id,revoked_at').eq('user_id',userId).eq('endpoint_hash',fingerprint).maybeSingle();
    if (error) throw Error('subscription_lookup_failed');
    const encrypted = sealSubscription(subscription, config.storageKey, userId);
    if (existing) {
      const changes = existing.revoked_at ? { encrypted_subscription: encrypted, revoked_at:null, enrolled_at:new Date().toISOString() } : {encrypted_subscription:encrypted};
      const result = await supabase.from('founder_notification_subscriptions').update(changes).eq('id',existing.id).eq('user_id',userId);
      if (result.error) throw Error('subscription_update_failed');
    } else {
      const result = await supabase.from('founder_notification_subscriptions').insert({ user_id:userId, endpoint_hash:fingerprint, encrypted_subscription:encrypted });
      if (result.error) return res.status(result.error.code === '23505' ? 409 : 503).json({error:'subscription_not_registered'});
    }
    return res.status(201).json({registered:true});
  } catch { return res.status(503).json({error:'subscription_registration_unavailable'}); }
});

founderNotificationsRouter.post('/unsubscribe', notificationRateLimit, requireInteractiveFounder, requireNotificationOwner, async (req: FounderRequest,res) => {
  try {
    const subscription = normalizePushSubscription(req.body);
    const { error } = await supabase.from('founder_notification_subscriptions').update({revoked_at:new Date().toISOString()})
      .eq('user_id',req.founder!.userId).eq('endpoint_hash',subscriptionFingerprint(subscription.endpoint)).is('revoked_at',null);
    if (error) throw Error('subscription_revoke_failed');
    return res.json({revoked:true});
  } catch { return res.status(503).json({error:'subscription_revocation_unavailable'}); }
});

founderNotificationsRouter.post('/test', notificationRateLimit, requireInteractiveFounder, requireNotificationOwner, async (req: FounderRequest,res) => {
  try {
    const config = founderPushConfig();
    if (!config) return res.status(503).json({error:'push_disabled'});
    const device = normalizePushSubscription(req.body);
    const userId = req.founder!.userId;
    const {data,error} = await supabase.from('founder_notification_subscriptions').update({last_test_at:new Date().toISOString()})
      .eq('user_id',userId).eq('endpoint_hash',subscriptionFingerprint(device.endpoint)).is('revoked_at',null)
      .or('last_test_at.is.null,last_test_at.lt.'+new Date(Date.now()-60_000).toISOString())
      .select('encrypted_subscription').maybeSingle();
    if (error) throw Error('test_claim_failed');
    if (!data) return res.status(429).json({error:'not_enrolled_or_test_rate_limited'});
    const registered = unsealSubscription(data.encrypted_subscription, config.storageKey, userId);
    const id = randomUUID();
    const status = await sendWebPush(registered, {title:'FCR · Test notification',body:'This is a test, not a workflow success.',tag:id,url:'/control-room/notifications'}, config.privateKey,config.subject,id);
    return res.status(status >= 200 && status < 300 ? 200 : 502).json({providerAccepted:status >= 200 && status < 300,providerStatus:status,deviceReceipt:'unverified'});
  } catch { return res.status(503).json({error:'test_delivery_unavailable',deviceReceipt:'unknown'}); }
});
