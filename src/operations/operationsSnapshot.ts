import { createGranolaReadOnlyClient } from '../integrations/granola/GranolaReadOnlyClient.js';

type Env = Record<string, string | undefined>;
type Json = Record<string, unknown>;
type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
type ReadResult = { data: Json; partial?: boolean };
type Reader = (() => Promise<ReadResult>) | null;
const keys = ['linear', 'vercel', 'cloudflare', 'runtimeErrors', 'errorLogs', 'github', 'stripe', 'growth', 'youtube', 'facebook', 'calendar', 'meetings', 'granola'] as const;
type Key = typeof keys[number];
type Section = { status: 'observed' | 'partial' | 'unavailable' | 'not_configured'; data: Json | null; observedAt: string | null };
function record(v: unknown): Json {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('invalid response');
  return v as Json;
}
function rows(v: unknown): Json[] {
  if (!Array.isArray(v)) throw new Error('invalid list');
  return v.map(record);
}
function string(v: unknown): string {
  if (typeof v !== 'string' || !v.trim()) throw new Error('invalid field');
  return v.slice(0, 500);
}
function optional(v: unknown): string | null {
  return typeof v === 'string' ? v.slice(0, 500) : null;
}
async function request(fetcher: Fetcher, url: string, init: RequestInit): Promise<Json> {
  const response = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('provider unavailable');
  return record(await response.json());
}
function metric(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new Error('invalid metric');
  return v;
}
function credential(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('invalid credential');
  return value;
}
async function googleReadToken(secret: string, fetcher: Fetcher, scope: string): Promise<string> {
  const config = record(JSON.parse(secret));
  const payload = await request(fetcher, 'https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({client_id:credential(config.client_id),client_secret:credential(config.client_secret),refresh_token:credential(config.refresh_token),grant_type:'refresh_token'}).toString(),
  });
  if (typeof payload.scope !== 'string' || !payload.scope.split(' ').includes(scope)) throw new Error('required read scope not proven');
  if (typeof payload.access_token !== 'string' || !payload.access_token.trim()) throw new Error('missing access token');
  return payload.access_token;
}
export function makeReaders(env: Env, fetcher: Fetcher = fetch, stripeWitness?: () => Promise<unknown>, now = () => new Date()): Record<Key, Reader> {
  const { FCR_OPERATIONS_LINEAR_KEY: linearKey, FCR_OPERATIONS_LINEAR_USER_ID: assignee, FCR_OPERATIONS_LINEAR_PROJECT_ID: project, FCR_OPERATIONS_VERCEL_TOKEN: vercelToken, FCR_OPERATIONS_VERCEL_PROJECT_ID: projectId, FCR_OPERATIONS_VERCEL_TEAM_ID: teamId, FCR_OPERATIONS_CLOUDFLARE_TOKEN: cfToken, FCR_OPERATIONS_CLOUDFLARE_ACCOUNT_ID: account, FCR_OPERATIONS_CLOUDFLARE_WORKERS: workerList } = env;
  const allowed = [...new Set((workerList ?? '').split(',').map(x => x.trim()).filter(x => /^[a-z0-9_-]{1,100}$/i.test(x)))].slice(0, 100);
  return {
    linear: linearKey && assignee && project ? async () => {
      const body = await request(fetcher, 'https://api.linear.app/graphql', { method: 'POST', headers: { Authorization: linearKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'query Operations($assignee: ID!, $project: ID!) { issues(first: 50, filter: {assignee: {id: {eq: $assignee}}, project: {id: {eq: $project}}, state: {type: {nin: ["completed", "canceled"]}}}) { nodes { identifier title priority state { name type } project { name } } pageInfo { hasNextPage } } }', variables: { assignee, project } }) });
      if (body.errors != null) throw new Error('provider error');
      const issues = record(record(body.data).issues);
      const next = record(issues.pageInfo).hasNextPage;
      if (typeof next !== 'boolean') throw new Error('missing page metadata');
      const items = rows(issues.nodes).map(x => ({ id: string(x.identifier), title: string(x.title), status: string(record(x.state).name), priority: typeof x.priority === 'number' ? x.priority : null, project: optional(record(x.project).name) }));
      return { data: { issues: items, openCount: next ? null : items.length }, partial: next };
    } : null,
    vercel: vercelToken && projectId && teamId ? async () => {
      const query = new URLSearchParams({ projectId, teamId, limit: '13' });
      const body = await request(fetcher, `https://api.vercel.com/v6/deployments?${query}`, { headers: { Authorization: `Bearer ${vercelToken}` } });
      const deployments = rows(body.deployments).slice(0, 13).map(x => { const meta = x.meta && typeof x.meta === 'object' ? record(x.meta) : {}; return { id: string(x.uid), project: string(x.name), state: string(x.state ?? x.readyState), branch: optional(meta.githubCommitRef), commit: optional(meta.githubCommitMessage) }; });
      const counts = { ready: 0, failed: 0, canceled: 0, other: 0 };
      for (const d of deployments) counts[d.state === 'READY' ? 'ready' : d.state === 'ERROR' ? 'failed' : d.state === 'CANCELED' ? 'canceled' : 'other']++;
      return { data: { deployments, counts, window: 'latest 13 deployments, selected project only' } };
    } : null,
    cloudflare: cfToken && account && /^[a-f0-9]{32}$/i.test(account) && allowed.length ? async () => {
      const body = await request(fetcher, `https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts`, { headers: { Authorization: `Bearer ${cfToken}` } });
      if (body.success !== true) throw new Error('provider error');
      const workers = rows(body.result).filter(x => typeof x.id === 'string' && allowed.includes(x.id)).map(x => ({ name: string(x.id), modifiedAt: optional(x.modified_on), createdAt: optional(x.created_on) }));
      const missingWorkers = allowed.filter(name => !workers.some(w => w.name === name));
      return { data: { workers, missingWorkers }, partial: missingWorkers.length > 0 };
    } : null,
    runtimeErrors: env.FCR_OPERATIONS_CLOUDFLARE_ANALYTICS_TOKEN && account && /^[a-f0-9]{32}$/i.test(account) && allowed.length ? async () => {
      const end = now(), start = new Date(end.getTime() - 7 * 86400000);
      // Bound concurrency and preserve missing/empty data as unknown, never zero.
      const workers = allowed.slice(0, 10);
      const results = await Promise.allSettled(workers.map(async worker => {
        const query = 'query Metrics($accountTag: string, $start: string, $end: string, $worker: string) { viewer { accounts(filter:{accountTag:$accountTag}) { workersInvocationsAdaptive(limit:100,filter:{scriptName:$worker,datetime_geq:$start,datetime_leq:$end,isPreview:0}) { sum { requests errors } dimensions { scriptName } } } } }';
        const body = await request(fetcher,'https://api.cloudflare.com/client/v4/graphql',{method:'POST',headers:{Authorization:'Bearer '+env.FCR_OPERATIONS_CLOUDFLARE_ANALYTICS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query,variables:{accountTag:account,start:start.toISOString(),end:end.toISOString(),worker}})});
        if (body.errors != null) throw new Error('analytics error');
        const accounts = rows(record(record(body.data).viewer).accounts);
        if (accounts.length !== 1) throw new Error('account scope missing');
        const groups = rows(accounts[0].workersInvocationsAdaptive);
        if (groups.length !== 1 || record(groups[0].dimensions).scriptName !== worker) throw new Error('worker observation missing');
        const sum = record(groups[0].sum);
        return {worker,requests:metric(sum.requests),errors:metric(sum.errors)};
      }));
      const observed = results.flatMap(r => r.status === 'fulfilled' ? [r.value] : []);
      if (!observed.length) throw new Error('no runtime metrics observed');
      return {data:{workers:observed,missingWorkers:allowed.filter(w=>!observed.some(r=>r.worker===w)),start:start.toISOString(),end:end.toISOString(),scope:'Production invocation analytics; sampled estimates, not complete error logs'},partial:observed.length!==allowed.length};
    } : null,
    errorLogs: env.FCR_OPERATIONS_CF_LOGS_TOKEN && account && /^[a-f0-9]{32}$/i.test(account) && allowed.length && /^[A-Za-z0-9_-]{1,100}$/.test(env.FCR_OPERATIONS_CF_LOGS_DATASET ?? '') ? async () => {
      const to=now().getTime(),from=to-7*86400000;
      const selected=allowed.slice(0,10);
      const query={queryId:'fcr-operations-error-counts',dry:true,view:'calculations',chartType:'aggregate',ignoreSeries:true,limit:10,timeframe:{from,to},parameters:{
        datasets:[env.FCR_OPERATIONS_CF_LOGS_DATASET],
        calculations:[{operator:'count',alias:'error_events'}],
        filters:[{key:'$metadata.service',type:'string',operation:'in',value:selected.join(',')},{key:'$metadata.error',type:'string',operation:'exists'}],
        filterCombination:'and',groupBys:[{type:'string',value:'$metadata.service'}]
      }};
      const body=await request(fetcher,'https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/observability/telemetry/query',{method:'POST',headers:{Authorization:'Bearer '+env.FCR_OPERATIONS_CF_LOGS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(query)});
      if(body.success!==true)throw new Error('log aggregation unavailable');
      const result=record(body.result),run=record(result.run),window=record(run.timeframe);
      if(run.status!=='COMPLETED'||run.accountId!==account||window.from!==from||window.to!==to)throw new Error('log query identity mismatch');
      const calculations=rows(result.calculations);
      if(calculations.length!==1||calculations[0].alias!=='error_events'||String(calculations[0].calculation).toLowerCase()!=='count')throw new Error('log calculation mismatch');
      const seen=new Set<string>();
      const groups=rows(calculations[0].aggregates).map(aggregate=>{
        const labels=rows(aggregate.groups);
        if(labels.length!==1||labels[0].key!=='$metadata.service')throw new Error('log group mismatch');
        const worker=string(labels[0].value);
        if(!selected.includes(worker)||seen.has(worker))throw new Error('unexpected log service');
        seen.add(worker);
        const sampleInterval=metric(aggregate.sampleInterval);
        if(sampleInterval<1)throw new Error('invalid sampling interval');
        return {worker,errorEvents:metric(aggregate.value),sampleInterval};
      });
      if(!groups.length)throw new Error('no observed log groups');
      const statistics=result.statistics&&typeof result.statistics==='object'?record(result.statistics):{};
      const abrLevel=statistics.abr_level===undefined?1:metric(statistics.abr_level);
      if(abrLevel<1)throw new Error('invalid query sampling');
      return {data:{window:{from:new Date(from).toISOString(),to:new Date(to).toISOString()},groups,missingWorkers:allowed.filter(w=>!seen.has(w)),abrLevel,scope:'Stored telemetry matching the error metadata filter; estimated when sampled; absence is unknown; not exhaustive log coverage'},partial:seen.size!==allowed.length||abrLevel!==1||groups.some(g=>g.sampleInterval!==1)};
    } : null,
    github: env.FCR_OPERATIONS_GITHUB_READ_TOKEN ? async () => {
      // Fixed FCR repository. No caller-supplied repository or ambient credential fallback.
      const base = 'https://api.github.com/repos/jussray/founder-control-room';
      const headers = { Authorization: 'Bearer ' + env.FCR_OPERATIONS_GITHUB_READ_TOKEN, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
      const [pullResponse, actions] = await Promise.all([
        fetcher(base + '/pulls?state=open&per_page=50', { headers, redirect: 'error', signal: AbortSignal.timeout(8000) }),
        request(fetcher, base + '/actions/runs?branch=main&per_page=20', { headers }),
      ]);
      if (!pullResponse.ok) throw new Error('provider unavailable');
      const pulls = rows(await pullResponse.json()).map(p => {
        if (typeof p.number !== 'number' || !Number.isSafeInteger(p.number)) throw new Error('invalid PR');
        return { number: p.number, title: string(p.title), draft: p.draft === true };
      });
      const hasNext = (pullResponse.headers.get('link') ?? '').includes('rel="next"');
      const runs = rows(actions.workflow_runs).map(r => ({ name: string(r.name), headSha: string(r.head_sha), status: string(r.status), conclusion: optional(r.conclusion) }));
      return { data: { pulls, openCount: hasNext ? null : pulls.length, runs, scope: 'FCR open PR window and latest 20 main Actions runs; not exact-head release proof' }, partial: hasNext };
    } : null,
    stripe: env.FCR_OPERATIONS_STRIPE_WITNESS_ENABLED === 'true' && stripeWitness ? async () => {
      const witness = record(await stripeWitness());
      if (witness.available !== true || witness.proof_scope !== 'latest_full_sync_run') throw new Error('Stripe witness unavailable');
      const runPresent = witness.run_present === true;
      return { data: { runPresent, status: optional(witness.status), closedAt: optional(witness.closed_at), reconciliationProven: witness.reconciliation_proven === true, scope:'Sanitized Stripe Sync witness only; no revenue, payout or settlement proof' }, partial: !runPresent || witness.reconciliation_proven !== true };
    } : null,
    growth: env.FCR_OPERATIONS_GA4_OAUTH_JSON && /^[0-9]{1,20}$/.test(env.FCR_OPERATIONS_GA4_PROPERTY_ID ?? '') ? async () => {
      const token = await googleReadToken(env.FCR_OPERATIONS_GA4_OAUTH_JSON ?? '',fetcher,'https://www.googleapis.com/auth/analytics.readonly');
      const body = await request(fetcher,'https://analyticsdata.googleapis.com/v1beta/properties/'+env.FCR_OPERATIONS_GA4_PROPERTY_ID+':runReport',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({dateRanges:[{startDate:'7daysAgo',endDate:'yesterday'}],metrics:[{name:'activeUsers'},{name:'sessions'}]})});
      const headers = rows(body.metricHeaders).map(x=>x.name);
      const resultRows = rows(body.rows ?? []);
      if (headers.join(',') !== 'activeUsers,sessions' || resultRows.length !== 1 || body.rowCount !== 1) throw new Error('aggregate data missing');
      const values = rows(resultRows[0].metricValues).map(x=>{if(typeof x.value!=='string'||!/^\d+$/.test(x.value)||!Number.isSafeInteger(Number(x.value)))throw new Error('invalid metric');return Number(x.value);});
      if (values.length !== 2) throw new Error('metric mismatch');
      const metadata = body.metadata && typeof body.metadata === 'object' ? record(body.metadata) : {};
      return { data:{activeUsers:values[0],sessions:values[1],scope:'One approved GA4 property, previous seven completed property-local days; excludes Facebook and YouTube'},partial:metadata.subjectToThresholding===true || (Array.isArray(metadata.samplingMetadatas)&&metadata.samplingMetadatas.length>0) };
    } : null,
    youtube: env.FCR_OPERATIONS_YOUTUBE_OAUTH_JSON && /^UC[A-Za-z0-9_-]{22}$/.test(env.FCR_OPERATIONS_YOUTUBE_CHANNEL_ID ?? '') ? async () => {
      const token = await googleReadToken(env.FCR_OPERATIONS_YOUTUBE_OAUTH_JSON ?? '',fetcher,'https://www.googleapis.com/auth/yt-analytics.readonly');
      const channel = env.FCR_OPERATIONS_YOUTUBE_CHANNEL_ID ?? '';
      // YouTube days are Pacific dates; request the seven completed days.
      const parts = new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now());
      const datePart = (type:string) => Number(parts.find(p=>p.type===type)?.value);
      const today = Date.UTC(datePart('year'),datePart('month')-1,datePart('day'));
      const dates = Array.from({length:7},(_,i)=>new Date(today-(7-i)*86400000).toISOString().slice(0,10));
      const names = ['views','estimatedMinutesWatched','subscribersGained','subscribersLost'];
      const params = new URLSearchParams({ids:'channel=='+channel,startDate:dates[0],endDate:dates[6],dimensions:'day',metrics:names.join(','),sort:'day'});
      const body = await request(fetcher,'https://youtubeanalytics.googleapis.com/v2/reports?'+params,{headers:{Authorization:'Bearer '+token}});
      if(rows(body.columnHeaders).map(x=>x.name).join(',')!==['day',...names].join(',')) throw new Error('YouTube header mismatch');
      if(!Array.isArray(body.rows)||body.rows.length===0) throw new Error('YouTube observation missing');
      const seen = new Set<string>();
      const observations = body.rows.map((value:unknown)=>{
        if(!Array.isArray(value)||value.length!==5||typeof value[0]!=='string'||!dates.includes(value[0])||seen.has(value[0]))throw new Error('invalid YouTube day');
        const day=value[0];
        seen.add(day);
        return {day,views:metric(value[1]),estimatedMinutesWatched:metric(value[2]),subscribersGained:metric(value[3]),subscribersLost:metric(value[4])};
      });
      const complete=seen.size===dates.length;
      // Never turn missing days into zeros or relabel an incomplete sum.
      const total = complete ? Object.fromEntries(names.map(name=>[name,observations.reduce((sum,row)=>sum+row[name as keyof Omit<typeof row,'day'>],0)])) : null;
      return {data:{channelId:channel,window:{start:dates[0],end:dates[6],timeZone:'America/Los_Angeles'},observations,totals:total,missingDays:dates.filter(d=>!seen.has(d)),scope:'Authorized channel daily analytics; views, watch time and subscription counts only; not revenue or cross-account totals'},partial:!complete};
    } : null,
    facebook: env.FCR_OPERATIONS_FACEBOOK_PAGE_TOKEN && /^[0-9]{1,30}$/.test(env.FCR_OPERATIONS_FACEBOOK_PAGE_ID ?? '') && /^v[0-9]{1,2}\.0$/.test(env.FCR_OPERATIONS_FACEBOOK_GRAPH_VERSION ?? '') ? async () => {
      const page = env.FCR_OPERATIONS_FACEBOOK_PAGE_ID ?? '';
      const version = env.FCR_OPERATIONS_FACEBOOK_GRAPH_VERSION ?? '';
      const end = new Date(Math.floor(now().getTime()/1000)*1000);
      const start = new Date(end.getTime()-7*86400000);
      const params = new URLSearchParams({metric:'page_media_view',period:'day',since:String(start.getTime()/1000),until:String(end.getTime()/1000)});
      const body = await request(fetcher,'https://graph.facebook.com/'+version+'/'+page+'/insights?'+params,{headers:{Authorization:'Bearer '+env.FCR_OPERATIONS_FACEBOOK_PAGE_TOKEN}});
      const series = rows(body.data);
      if (series.length !== 1 || series[0].name !== 'page_media_view' || series[0].period !== 'day' || series[0].id !== page+'/insights/page_media_view/day') throw new Error('Facebook observation identity mismatch');
      const values = rows(series[0].values);
      if (!values.length || values.length > 8) throw new Error('Facebook daily observation missing or out of scope');
      const seen = new Set<number>();
      const daily = values.map(v=>{
        const endTime=string(v.end_time);
        const epoch=Date.parse(endTime);
        if(!Number.isFinite(epoch)||epoch<=start.getTime()||epoch>end.getTime()||seen.has(epoch))throw new Error('invalid Facebook daily window');
        seen.add(epoch);
        const count=metric(v.value);
        if(!Number.isSafeInteger(count))throw new Error('invalid Facebook view count');
        return {endTime:new Date(epoch).toISOString(),mediaViews:count};
      }).sort((a,b)=>a.endTime.localeCompare(b.endTime));
      const paging = body.paging && typeof body.paging==='object' ? record(body.paging) : {};
      // Do not follow provider-supplied URLs, which may contain credentials.
      // Preserve daily measurements rather than asserting a complete period total.
      return {data:{pageId:page,metric:'page_media_view',definition:'Times Page content was played or displayed; includes videos, posts, stories and ads',requestedWindow:{since:start.toISOString(),until:end.toISOString()},daily,total:null,scope:'Provider-returned daily points only; no reach, follower growth or period-total claim'},partial:daily.length!==7||typeof paging.next==='string'};
    } : null,
    calendar: env.FCR_OPERATIONS_CALENDAR_OAUTH_JSON && env.FCR_OPERATIONS_CALENDAR_ID ? async () => {
      const token = await googleReadToken(env.FCR_OPERATIONS_CALENDAR_OAUTH_JSON ?? '',fetcher,'https://www.googleapis.com/auth/calendar.freebusy');
      const start=now(),end=new Date(start.getTime()+7*86400000);
      const id=env.FCR_OPERATIONS_CALENDAR_ID ?? '';
      const body=await request(fetcher,'https://www.googleapis.com/calendar/v3/freeBusy',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({timeMin:start.toISOString(),timeMax:end.toISOString(),items:[{id}]})});
      const entry=record(record(body.calendars)[id]);
      if (entry.errors !== undefined) throw new Error('calendar unavailable');
      const busy=rows(entry.busy);
      for(const interval of busy){if(!Number.isFinite(Date.parse(string(interval.start)))||!Number.isFinite(Date.parse(string(interval.end)))||Date.parse(string(interval.end))<=Date.parse(string(interval.start)))throw new Error('invalid interval');}
      return { data:{busyIntervals:busy.length,start:start.toISOString(),end:end.toISOString(),scope:'Approved calendar free/busy only; not meeting count, event details or personal schedule'} };
    } : null,
    meetings: env.FCR_OPERATIONS_MEETINGS_ENABLED==='true' && env.FCR_OPERATIONS_MEETINGS_OAUTH_JSON && env.FCR_OPERATIONS_MEETINGS_CALENDAR_ID && env.FCR_OPERATIONS_MEETINGS_CALENDAR_ID!=='primary' ? async () => {
      const token=await googleReadToken(env.FCR_OPERATIONS_MEETINGS_OAUTH_JSON??'',fetcher,'https://www.googleapis.com/auth/calendar.events.readonly');
      const calendar=env.FCR_OPERATIONS_MEETINGS_CALENDAR_ID??'';
      const start=now(),end=new Date(start.getTime()+7*86400000);
      // Dedicated approved work-meeting calendar only. No names, descriptions, attendees or times in the dashboard.
      const params=new URLSearchParams({timeMin:start.toISOString(),timeMax:end.toISOString(),singleEvents:'true',showDeleted:'false',maxResults:'250',eventTypes:'default',fields:'nextPageToken,items(id,status)'});
      const body=await request(fetcher,'https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(calendar)+'/events?'+params,{headers:{Authorization:'Bearer '+token}});
      const events=rows(body.items??[]);
      const ids=new Set<string>();
      let count=0;
      for(const event of events){
        const id=string(event.id);
        if(ids.has(id)||!['confirmed','tentative','cancelled'].includes(String(event.status)))throw new Error('invalid meeting instance');
        ids.add(id);
        if(event.status!=='cancelled')count++;
      }
      const partial=typeof body.nextPageToken==='string'&&body.nextPageToken.length>0;
      return {data:{window:{start:start.toISOString(),end:end.toISOString()},scheduledMeetingInstances:partial?null:count,observedPageCount:count,scope:'Non-cancelled scheduled instances overlapping the next seven days in an explicitly designated work-meeting calendar; not attendance or completed meetings'},partial};
    } : null,
    granola: env.FCR_OPERATIONS_GRANOLA_ENABLED === 'true' && env.GRANOLA_READ_ENABLED === 'true' && env.GRANOLA_API_KEY && env.GRANOLA_ALLOWED_FOLDER_ID ? async () => {
      const client = createGranolaReadOnlyClient({
        apiKey: env.GRANOLA_API_KEY ?? '',
        allowedFolderId: env.GRANOLA_ALLOWED_FOLDER_ID ?? '',
        fetchImpl: (async (input, init) => fetcher(String(input), init ?? {})) as typeof fetch,
      });
      const result = await client.listNotes();
      // Count only; do not expose meeting titles, transcripts or note bodies.
      return { data: { notesInWindow: result.notes.length, scope: 'First page of approved folder; not a calendar or seven-day meeting count' }, partial: result.hasMore };
    } : null,
  };
}
export async function collectOperations(readers: Record<Key, Reader>, now = () => new Date()) {
  const entries = await Promise.all(keys.map(async (key): Promise<[Key, Section]> => {
    const read = readers[key];
    if (!read) return [key, { status: 'not_configured', data: null, observedAt: null }];
    try {
      const result = await read();
      return [key, { status: result.partial ? 'partial' : 'observed', data: result.data, observedAt: now().toISOString() }];
    } catch {
      return [key, { status: 'unavailable', data: null, observedAt: null }];
    }
  }));
  const sections = Object.fromEntries(entries) as Record<Key, Section>;
  const coverageGaps = ['stripe_revenue_payouts_settlement', 'facebook_growth', ...(sections.youtube.status === 'observed' ? [] : ['youtube_growth']), ...(sections.meetings.status==='observed'?[]:['calendar_meeting_counts']), 'complete_runtime_error_logs'];
  return {
    schema: 'fcr/operations@1',
    sections,
    coverageGaps,
    providerReadsComplete: keys.every(key => sections[key].status === 'observed'),
    // A bounded snapshot cannot prove the deployed revision or end-to-end release.
    fullyIntegrated: false,
  };
}
