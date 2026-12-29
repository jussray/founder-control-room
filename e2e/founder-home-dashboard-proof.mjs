// Founder Home dashboard proof — real browser, real static frontend, stub API.
//
// What this proves: the signed-in Control Room shell at /control-room/ renders
// the cinematic Home surface (sidebar, topbar, hero, KPI strip, Active
// projects, Today's focus, Live signals, section tiles) from the JSON the
// founder API returns; every KPI figure equals the served data; anything FCR
// does not observe is rendered as UNKNOWN / "Not connected" and carries no
// digits; the tab contract other proofs depend on (`.tabs button[data-tab]`,
// `#new-project-form`, `#project-list .card`, `.founder-email`) still holds
// without a click; the `?tab=` deep link through stack-router.js still
// activates a tab; the founder-facing visual authority renders Same Truth /
// Higher Outcomes while ULTRATHINK stays behind the UI; nothing overflows at
// 1440 and 390; and the signed-out surface is the unchanged magic-link card.
//
// What this does NOT prove: the real Express routes, Supabase, GitHub, or
// production deployment. Those are e2e/run.mjs (npm run test:e2e) and CI.
// The API here is a stub at the network boundary so this proof runs with
// nothing but Node, Playwright and the checked-out public/ directory.

import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import {readProgressScope,summarizePortfolioProgress} from '../src/lib/portfolioProgress.ts';

for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) delete process.env[key];
process.env.NO_PROXY = '*';
process.env.no_proxy = '*';

const REPO_ROOT = dirname(fileURLToPath(new URL('.', import.meta.url)));
const PUBLIC_DIR = resolve(REPO_ROOT, 'public');
const OUT_DIR = resolve(REPO_ROOT, 'test-results');
const FOUNDER_EMAIL = 'founder@example.com';

const CSP = readFileSync(resolve(PUBLIC_DIR, '_headers'), 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .find((line) => line.startsWith('Content-Security-Policy:'))
  ?.slice('Content-Security-Policy:'.length)
  .trim();
if (!CSP) throw new Error('public/_headers no longer declares a Content-Security-Policy');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};

const NOW = Date.now();
const iso = (minutesAgo) => new Date(NOW - minutesAgo * 60_000).toISOString();

const FIXTURE = {
  projects: [
    { slug: 'sekret-bip', name: 'Se’kret Bip', repo_identifier: 'fixture/bip', repo_provider: 'github', risk_level: 'high', status: 'active' },
    { slug: 'chief-ai', name: 'Chief AI', repo_provider: 'github', risk_level: 'medium', status: 'active' },
    { slug: 'storyengine', name: 'StoryEngine', repo_provider: 'github', risk_level: 'low', status: 'archived' },
  ],
  tasks: [
    { id: 'm-1', title: 'Review Bip partnership proposal', status: 'in_review', risk_level: 'high', project: { slug: 'sekret-bip' } },
    { id: 'm-2', title: 'Finalize Chief vNext roadmap', status: 'proposed', risk_level: 'medium', project: { slug: 'chief-ai' } },
    { id: 'm-3', title: 'Approve L99 market testing plan', status: 'approved', risk_level: 'medium', project: { slug: 'chief-ai' } },
    { id: 'm-4', title: 'Record founder update', status: 'sandboxed', risk_level: 'low', project: { slug: 'storyengine' } },
    { id: 'm-5', title: 'Ship static path fix', status: 'integrated', risk_level: 'low', project: { slug: 'storyengine' } },
    { id: 'm-6', title: 'Front door recovery', status: 'deployed', risk_level: 'high', project: { slug: 'sekret-bip' } },
    { id: 'm-7', title: 'Old idea', status: 'rejected', risk_level: 'low', project: { slug: 'chief-ai' } },
  ],
  activity: [
    { created_at: iso(0), project: { slug: 'founder-control-room' }, severity: 'info', event_type: 'project_registry_read' },
    { created_at: iso(0), project: { slug: 'founder-control-room' }, severity: 'info', event_type: 'l99_status_read' },
    { created_at: iso(2), project: { slug: 'sekret-bip' }, severity: 'info', event_type: 'mission.in_review' },
    { created_at: iso(14), project: { slug: 'chief-ai' }, severity: 'warning', event_type: 'ci.failed' },
    { created_at: iso(37), project: { slug: 'storyengine' }, severity: 'info', event_type: 'mission.integrated' },
    { created_at: iso(61), project: { slug: 'sekret-bip' }, severity: 'info', event_type: 'proof.recorded' },
    { created_at: iso(120), project: { slug: 'chief-ai' }, severity: 'error', event_type: 'deploy.rolled_back' },
    { created_at: iso(180), project: { slug: 'storyengine' }, severity: 'info', event_type: 'project.registered' },
    { created_at: iso(240), project: { slug: 'sekret-bip' }, severity: 'info', event_type: 'agent.assigned' },
  ],
  l99: {
    standaloneLaunchReady: false,
    redTeamVerdict: 'Two gates pass; one has not run.',
    oodaFiringOrder: [
      { order: 1, label: 'Authority chain', status: 'pass', requiresApproval: false },
      { order: 2, label: 'Evidence receipt', status: 'pass', requiresApproval: false },
      { order: 3, label: 'Founder approval', status: 'not_run', requiresApproval: true },
    ],
  },
  costs: { totalUsd: 1.2345, byAgent: [{ agentName: 'claude-builder', provider: 'anthropic', inputTokens: 100, outputTokens: 50, costUsd: 1.2345 }] },
  agents: [{ id: 'claude-builder', label: 'Claude builder' }],
  levels: [{ level: 'L1', label: 'Read' }],
  templates: [],
};

const IN_FLIGHT = new Set(['proposed', 'sandboxed', 'in_review', 'approved']);
const LIVE_SIGNALS = FIXTURE.activity.filter((ev) => !/_read$/.test(ev.event_type));
const expectedInFlight = FIXTURE.tasks.filter((t) => IN_FLIGHT.has(t.status)).length;
const expectedInReview = FIXTURE.tasks.filter((t) => t.status === 'in_review').length;
const expectedLanded = FIXTURE.tasks.filter((t) => t.status === 'integrated' || t.status === 'deployed').length;

function startServer(mode) {
  const promptOsCommandIntakeRequests = [];
  const json = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': CSP });
    res.end(JSON.stringify(body));
  };

  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = url.pathname;

    if (path === '/auth/me') {
      return mode === 'signed-out'
        ? json(res, 401, { success: false, error: 'No founder session' })
        : json(res, 200, { success: true, data: { founder: { email: FOUNDER_EMAIL } } });
    }
    // These founder fixtures do not have a separate member session.
    if (path === '/auth/member/me') return json(res, 401, { success: false, error: { code: 'UNAUTHENTICATED' } });
    if (mode === 'signed-out' && path.startsWith('/auth/')) return json(res, 401, { error: 'unauthenticated' });

    if (req.method === 'POST' && path === '/promptos/command-intake') {
      let raw = '';
      req.on('data', (chunk) => { raw += chunk; });
      req.on('end', () => {
        let body;
        try { body = JSON.parse(raw); } catch { return json(res, 400, { error: 'invalid JSON' }); }
        promptOsCommandIntakeRequests.push(body);
        // Each viewport receives valid, invalid-authority, then valid responses.
        const unsafeResponse = promptOsCommandIntakeRequests.length % 3 === 2;
        return json(res, 200, {
          intake: {
            contract: 'juss/fcr-public-command-intake@v1',
            receivedFrom: 'chief-ai-machine',
            sourceIntentFingerprint: 'a'.repeat(64),
            chiefHandoffFingerprint: 'b'.repeat(64),
            project: 'promptos',
            commandId: 'ai-mastery-v6',
            capabilityId: 'ai-mastery-v6',
            specialistProduct: 'promptos',
            requestedOutcome: 'Proposal accepted for capability planning.',
            acceptedForCapabilityPlanning: true,
            acceptedForAuthorityResolution: false,
            authorityState: 'unresolved',
            actionAuthority: false,
            executionAuthorized: false,
            nextRequiredContract: 'juss-v10/capability-plan@v1',
            chiefReleaseSha: 'c'.repeat(40),
          },
          proposalOnly: true,
          acceptedForAuthorityResolution: false,
          executionAuthorized: unsafeResponse,
          nextRequiredContract: 'juss-v10/capability-plan@v1',
        });
      });
      return;
    }

    if (req.method === 'POST' && /^\/projects\/[^/]+\/missions$/.test(path)) {
      return setTimeout(() => json(res, 201, {
        mission: {
          id: 'chat-mission-1',
          title: 'Founder chat fixture',
          description: 'Founder Chat intent fixture',
          status: 'proposed',
          risk_level: 'high',
        },
      }), 250);
    }
    if (req.method === 'POST' && path === '/missions/chat-mission-1/council/run') {
      if (mode === 'chat-down') return json(res, 503, { error: 'Council unavailable' });
      return json(res, 201, {
        executionState: 'complete',
        conversation: {
          id: 'chat-conversation-1',
          outcome: 'Smallest next move: inspect the signup flow before proposing a patch.',
        },
        relay: {
          transcript: {
            state: 'complete',
            hops: [{ answer: 'Smallest next move: inspect the signup flow before proposing a patch.' }],
          },
        },
      });
    }

    if (req.method === 'POST' && path === '/missions/chat-mission-1/council/fastlane') {
      return json(res, 202, {
        mode: 'fastlane',
        executionState: 'awaiting_acceptance',
        conversation: { id: 'fastlane-conversation-1', round: 1, outcome: 'awaiting_acceptance' },
        result: { transcript: { state: 'awaiting_acceptance', stage3: { tasks: [{ acceptance: 'PENDING' }] } } },
        budget: { requestedModelPasses: 9, providerCallsAuthorized: false, preserveRequiredVerification: true },
      });
    }
    if (req.method === 'GET' && path.endsWith('/council/fastlane/readiness')) return json(res, 200, { state: 'ready', availablePeers: ['codex', 'claude-code', 'gemini', 'perplexity', 'deepseek', 'muse'], requiredMinimum: 2, modelAdapterInvocations: 0 });
    const api = {
      '/projects': { projects: FIXTURE.projects },
      '/dashboard/tasks': { tasks: FIXTURE.tasks },
      '/dashboard/portfolio-progress': (()=> {
        const now=Date.now(), timestamp=new Date(now).toISOString();
        const scope=readProgressScope(['alpha','beta','gamma'].map(id=>({id,repo_provider:'github',repo_identifier:'fixture/'+id,verification_cadence_minutes:15})),3);
        const base={repository_provider:'github',branch:'main',commit_sha:'a'.repeat(40),manifest_hash:'b'.repeat(64),signature_verified:true,scanned_at:timestamp,received_at:timestamp};
        return summarizePortfolioProgress(scope,[
         {...base,project_id:'alpha',repository_identifier:'fixture/alpha',source:'active_scan',overall_status:'passed',runner:{provider:'github',mode:'control-room-active-scan',source_scan_status:'passed',resolution_complete:true,effective_status:'passed',unresolved_finding_count:0}},
         {...base,project_id:'beta',repository_identifier:'fixture/beta',source:'repo_ping',delivery_id:'synthetic',overall_status:'warning',runner:{provider:'github-actions'}}
        ],2,now);
      })(),
      '/dashboard/operations': {schema:'fcr/operations@1',sections:{
        linear:{status:'observed',observedAt:iso(0),data:{openCount:4,issues:[]}},
        vercel:{status:'partial',observedAt:iso(0),data:{counts:{ready:7,failed:0,canceled:6,other:0}}},
        stripe:{status:'not_configured',data:null,observedAt:null}
      }},
      '/dashboard/activity': { activity: FIXTURE.activity },
      '/dashboard/signalloop-review-inbox': {
        schema: 'fcr/signalloop-review-inbox@1',
        publication: 'not-authorized',
        items: [],
      },
      '/dashboard/costs': FIXTURE.costs,
      '/dashboard/jusspay-observations': {state:'no_observations',scope:'latest_ingested_receipts',currency:'usd',receiptCount:0,availableReceiptCount:0,partial:false,newestObservedAt:null,observedGrossMinor:null,paymentOrders:0,refundHoldOrders:0,disputeHoldOrders:0,netRevenueMinor:null,settlementVerified:false,byProduct:[]},
      '/agents': { agents: FIXTURE.agents },
      '/authority-levels': { levels: FIXTURE.levels },
      '/promptos': { templates: FIXTURE.templates },
    };
    if (path === '/version') return json(res, 200, { gitSha: 'c'.repeat(40), service: 'fixture' });
    if (path === '/l99/status') {
      return mode === 'l99-down' ? json(res, 503, { error: 'L99 status unavailable' }) : json(res, 200, FIXTURE.l99);
    }
    if (mode === 'reads-down' && (path === '/projects' || path === '/dashboard/activity')) {
      return json(res, 503, { error: `${path} unavailable` });
    }
    if (path === '/operator/continuity' && url.searchParams.get('projectSlug') === 'sekret-bip' && url.searchParams.get('repositoryFullName') === 'fixture/bip') return json(res,200,{items:[{taskId:'fixture-open',progress:{recordedPercent:50,activeView:true,currentPercent:null}},{taskId:'fixture-archived',progress:{recordedPercent:100,activeView:false,currentPercent:null}},{taskId:'fixture-stale',progress:{recordedPercent:null,activeView:true,currentPercent:null}}]});
    if (path in api) return json(res, 200, api[path]);
    const projectMatch = path.match(/^\/projects\/([^/]+)(?:\/(releases|connections|files))?$/);
    if (projectMatch) {
      const project = FIXTURE.projects.find((p) => p.slug === decodeURIComponent(projectMatch[1]));
      if (!project) return json(res, 404, { error: 'Project not found' });
      if (projectMatch[2] === 'releases') return json(res, 200, { releases: [] });
      if (projectMatch[2] === 'connections') return json(res, 200, { connections: [] });
      if (projectMatch[2] === 'files') return json(res, 200, { ref: url.searchParams.get('ref') ?? 'main', path: url.searchParams.get('path') ?? '', entries: [{ type: 'file', path: 'README.md' }] });
      return json(res, 200, { project, live: { defaultBranch: 'main' } });
    }
    if (/^\/missions\/[^/]+\/council\/fastlane\/readiness$/.test(path)) return json(res, 200, { state: 'ready', availablePeers: ['codex', 'claude-code', 'gemini', 'perplexity', 'deepseek', 'muse'], requiredMinimum: 2, modelAdapterInvocations: 0 });
    if (/^\/missions\/[^/]+\/council$/.test(path)) return json(res, 200, { conversations: [] });
    if (/^\/missions\/[^/]+\/runs$/.test(path)) return json(res, 200, { runs: [] });
    if (/^\/missions\/[^/]+\/costs$/.test(path)) return json(res, 200, { totalUsd: 0, costs: [] });
    if (path === '/automation/conveyor/') return json(res, 200, { contract: 'founder-control-room/n8n-conveyor@v3', readiness: { state: 'not-configured' } });
    if (path === '/projects/sekret-bip/shell-state') return json(res, 404, { error: 'shell-state not stubbed' });
    if (path.startsWith('/api/')) { console.log(`  (unstubbed 404: ${path})`); return json(res, 404, { error: 'not stubbed' }); }

    let filePath = normalize(join(PUBLIC_DIR, decodeURIComponent(path)));
    if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
    if (existsSync(filePath) && statSync(filePath).isDirectory()) filePath = join(filePath, 'index.html');
    if (!existsSync(filePath)) { console.log(`  (static 404: ${path})`); return json(res, 404, { error: 'not found' }); }
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] ?? 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Security-Policy': CSP });
    createReadStream(filePath).pipe(res);
  });

  return new Promise((resolveServer) => {
    server.listen(0, '127.0.0.1', () => resolveServer({ server, baseUrl: `http://127.0.0.1:${server.address().port}`, promptOsCommandIntakeRequests }));
  });
}

let failures = 0;
function assert(condition, message) {
  if (condition) console.log(`  ok — ${message}`);
  else { failures += 1; console.error(`  FAIL — ${message}`); }
}

async function noOverflow(page, label) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
  assert(scrollWidth <= innerWidth, `${label}: no horizontal overflow (scrollWidth ${scrollWidth} ≤ viewport ${innerWidth})`);
}

async function withPage(browser, viewport, fn) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const networkDiagnostics = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    if (/shell-state$/.test(msg.location()?.url ?? '')) { networkDiagnostics.push(msg.location().url); return; }
    const url = msg.location()?.url ?? '';
    if (url && new URL(url).origin === new URL(page.url()).origin
      && new URL(url).pathname === '/auth/member/me'
      && /^Failed to load resource: the server responded with a status of 401\b/.test(msg.text())) {
      networkDiagnostics.push(url);
      return;
    }
    consoleErrors.push(`${msg.text()} @ ${url}`);
  });
  try {
    await fn(page);
  } finally {
    await context.close();
  }
  if (networkDiagnostics.length) console.log(`  (${networkDiagnostics.length} expected network diagnostic(s): ${JSON.stringify([...new Set(networkDiagnostics)])})`);
  return { pageErrors, consoleErrors };
}

mkdirSync(OUT_DIR, { recursive: true });
const browser = await chromium.launch();

console.log('\n[1] Home summary uses current data and drills into visible Control / Proof navigation');
{
  const {server,baseUrl}=await startServer('full');
  const {pageErrors,consoleErrors}=await withPage(browser,{width:1280,height:720},async(page)=>{
    let release;
    const apiGate=new Promise((resolveGate)=>{release=resolveGate;});
    await page.route((url)=>url.pathname.endsWith('/version'),
      async(route)=>{await apiGate;await route.continue();});
    await page.goto(baseUrl+'/control-room/',{waitUntil:'load'});
    await page.waitForSelector('.founder-home',{state:'visible'});
    assert(JSON.stringify(await page.locator('.founder-screen-nav button').allInnerTexts())
      ===JSON.stringify(['Home','Control','Chief','PromptOS','Proof']),
      'exactly five founder screens are visible');
    assert(await page.locator('.tabs[data-legacy-tabs=true]').isHidden(),
      'original tabs exist for compatibility but are not visible primary navigation');
    assert((await page.locator('.founder-home-grid').count())===0,
      'unread data is never presented as an observed metric');
    // Legacy project hydration may render a new shell; leave only the
    // dashboard-exclusive version request pending and wait for the actual input.
    await page.waitForFunction(()=>document.querySelector('.founder-home [data-founder-chat-input]')?.disabled===false);
    const composer = await page.waitForSelector('.founder-home > [data-home-founder-chat]:first-child',
      {state:'visible',timeout:10000});
    const chat = page.locator('.founder-home > [data-home-founder-chat]:first-child');
    assert(await page.locator('.founder-home [data-founder-chat-input]').isVisible(),
      'actual founder composer renders while dashboard reads are still held');
    assert((await page.locator('[data-chief-noop]').count())===0,'no dead Chief form replaces the real composer');
    await chat.locator('[data-founder-chat-input]').fill('Keep this unsent draft while the dashboard loads');
    release();
    await page.waitForSelector('.founder-home-grid',{state:'visible',timeout:15000});
    assert(await composer.evaluate((panel) => panel===document.querySelector('.founder-home > [data-home-founder-chat]:first-child')),
      'dashboard results preserve the exact connected composer node');
    assert(await chat.isVisible(),'composer remains visible after dashboard data arrives');
    assert((await chat.locator('[data-founder-chat-input]').inputValue())==='Keep this unsent draft while the dashboard loads','dashboard hydration cannot erase an unsent founder turn');
    // Provider evidence must arrive on Home without an evidence-link click or manual refresh.
    await page.locator('.founder-home [data-operations-results] [data-truth=observed]').waitFor({state:'visible'});
    const operationsRefresh=page.locator('.founder-home [data-operations-refresh]');
    await operationsRefresh.waitFor({state:'visible'});
    await page.waitForFunction(()=>!document.querySelector('[data-operations-refresh]')?.disabled);
    const nextRead=page.waitForResponse(response=>new URL(response.url()).pathname==='/dashboard/operations'&&response.request().method()==='GET');
    await operationsRefresh.click();
    await nextRead;
    await page.locator('.founder-home [data-operations-results] [data-truth=observed]').waitFor({state:'visible'});
    assert((await page.locator('[data-operations-results]').innerText()).includes('"openCount": 4'),'Operations renders returned provider data');
    assert((await page.locator('[data-operations-status]').innerText()).includes('Integration incomplete'),'Partial and missing providers block completeness');
    assert((await page.locator('[data-operations-results] [data-truth=not_configured]').count())===1,'Unconfigured provider is explicit');
    const inbox = page.locator('[data-private-messages]');
    await inbox.getByText('No SignalLoop review drafts returned.').waitFor();
    assert(await inbox.getByRole('button', { name: 'Refresh inbox' }).isEnabled(),
      'Founder review inbox is readable and refreshable without authorizing publication');
    assert(await inbox.getByText(/Nothing here authorizes publication/).isVisible(),
      'review inbox states the publication boundary');
    const cards=await page.locator('.founder-home-card').allInnerTexts();
    assert(cards.length===4,'Home exposes exactly four summary metrics');
    assert(cards[0].includes('Projects')&&cards[0].includes(String(FIXTURE.projects.length)),
      'project count matches the served projects');
    assert(cards[1].includes('Active work')&&cards[1].includes('5'),
      'active work excludes deployed and rejected tasks');
    assert(cards[2].includes('Needs founder')&&cards[2].includes('2'),
      'in-review and approved work remain founder attention items');
    assert(cards[3].includes('Runtime SHA')&&cards[3].includes('cccccccccccc'),
      'runtime SHA is the observed (fixture) identity, not an invented version');
    const gate=await page.locator('.founder-next-gate').innerText();
    assert(gate.includes('Review Bip partnership proposal')&&gate.includes('Recent evidence events: 9'),
      'next gate and evidence count match the served mission and activity records');
    assert((await page.locator('.founder-email').innerText())===FOUNDER_EMAIL,
      'Home retains the founder-only session');
    const progress=page.getByRole('region',{name:'Portfolio launch evidence'});
    const bar=progress.locator('progress');
    await bar.waitFor();
    assert(await bar.evaluate(e=>e.value===2&&e.max===3),'actual reducer aggregate appears as 2/3 registered evidence, not launch completion');
    const evidence=await progress.innerText();
    assert(evidence.includes('Provider active-scan observations: 1')&&evidence.includes('Authenticated inbound repo_ping packets: 1'),'active scans and authenticated inbound packets are visually distinct');
    assert(evidence.includes('Exact-main CI: Unknown')&&evidence.includes('Deployment: Unknown')&&evidence.includes('Verified runtime: Unknown'),'no unearned CI/deploy/runtime status');
    assert(await chat.locator('[data-founder-chat-input]').inputValue()==='Keep this unsent draft while the dashboard loads','progress panel does not discard composer draft');
    await progress.getByRole('button',{name:'Refresh evidence'}).click();
    await bar.waitFor();
    assert(await bar.evaluate(e=>e.value===2&&e.max===3),'real refresh re-reads valid scoped fixture');
    await noOverflow(page,'desktop Home');
    await page.screenshot({path:join(OUT_DIR,'founder-home-desktop.png'),fullPage:true});

    await page.locator('[data-home-target=control]').click();
    await page.waitForSelector('#new-project-form',{state:'visible'});
    await page.waitForSelector('#project-list .card',{state:'visible'});
    assert((await page.locator('#project-list .card').count())===FIXTURE.projects.length,
      'Control Overview preserves the existing founder project registry');
    assert((await page.locator('[data-control-view=overview][aria-current=page]').count())===1,
      'Control Overview is the active secondary screen');
    await page.locator('#project-list .card').first().click();
    await page.waitForSelector('#project-detail',{state:'visible'});
    assert((await page.locator('#project-detail').innerText()).includes('Se’kret Bip'),
      'project detail is operational through Control');
    await page.locator('[data-control-view=work]').click();
    await page.waitForSelector('#mission-lanes .card[data-id="m-1"]',{state:'visible'});
    assert((await page.locator('#mission-lanes .lane').count())===8,
      'all eight mission lanes remain available');
    await page.locator('#mission-lanes .card[data-id="m-1"]').click();
    await page.waitForSelector('#mission-detail',{state:'visible'});
    assert((await page.locator('#mission-detail').innerText()).includes('Review Bip partnership proposal'),
      'selected mission details remain visible');
    for(const selector of ['#log-council-form button[type=submit]','#log-cost-form button[type=submit]']){
      const button=page.locator(selector);
      await button.scrollIntoViewIfNeeded();
      const a=await button.boundingBox(),b=await page.locator('.launch-dock').boundingBox();
      const covered=Boolean(a&&b&&a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y);
      assert(Boolean(a&&b&&!covered),selector+' is not covered by founder dock');
    }

    await page.locator('.founder-screen-nav button').filter({hasText:/^Proof$/}).click();
    await page.waitForSelector('#activity-list .card',{state:'visible'});
    assert((await page.locator('#activity-list .card').count())===FIXTURE.activity.length,
      'Proof retains full source audit history');
    assert((await page.locator('[data-proof-view=truth-dashboard]').count())===1,
      'Truth Console is reachable from Proof without another primary screen');
  });
  assert(pageErrors.length===0,'no unexpected JS exceptions on desktop: '+JSON.stringify(pageErrors));
  assert(consoleErrors.length===0,'no unexpected console errors on desktop: '+JSON.stringify(consoleErrors));
  server.close();
}

console.log('\n[2] Old deep links migrate to five-screen routes on mobile');
{
  const {server,baseUrl}=await startServer('full');
  const {pageErrors}=await withPage(browser,{width:390,height:844},async(page)=>{
    await page.goto(baseUrl+'/control-room/?tab=terminal',{waitUntil:'load'});
    await page.waitForSelector('#terminal-project-slug',{state:'visible'});
    assert(new URL(page.url()).searchParams.get('screen')==='control'
      &&new URL(page.url()).searchParams.get('view')==='execution',
      'legacy terminal URL migrates to Control Execution');
    await page.locator('.founder-screen-nav button').filter({hasText:/^Home$/}).click();
    await page.waitForSelector('.founder-home-grid',{state:'visible'});
    const progressMobile=page.getByRole('region',{name:'Portfolio launch evidence'});
    await progressMobile.locator('progress').waitFor();
    assert(await progressMobile.locator('progress').evaluate(e=>e.value===2&&e.max===3),'mobile has same bounded aggregate');
    await noOverflow(page,'mobile Home');
    await page.screenshot({path:join(OUT_DIR,'founder-home-mobile.png'),fullPage:true});
    await page.goto(baseUrl+'/control-room/?tab=truth-claims',{waitUntil:'load'});
    await page.waitForSelector('[data-truth-screen=truth-claims]',{state:'visible'});
    assert(new URL(page.url()).searchParams.get('screen')==='proof'
      &&new URL(page.url()).searchParams.get('view')==='truth-claims',
      'legacy Truth Console URL migrates to Proof Claims');
    await noOverflow(page,'mobile Proof Claims');
    // Search & Evidence tile target (HOME_TILES) and the search-evidence.html
    // compatibility alias both resolve to the single guarded Search Console panel.
    await page.goto(baseUrl+'/control-room/?tab=truth-seo',{waitUntil:'load'});
    await page.locator('[data-truth-screen] h2').filter({hasText:/^Search Console · /}).waitFor({state:'visible'});
    const sitePicker=page.locator('[data-truth-screen] select[aria-label="Published Search Console site"]');
    await sitePicker.waitFor({state:'visible'});
    assert((await sitePicker.inputValue())==='jussco',
      'Search Console panel defaults to the allowlisted Juss & Co property');
    const options=await sitePicker.locator('option').evaluateAll(nodes=>nodes.map(node=>node.value));
    assert(JSON.stringify(options)===JSON.stringify(['jussco','fcr']),
      'Search Console limits browser property selection to Juss & Co and Founder Control Room');
    assert(new URL(page.url()).searchParams.get('screen')==='proof'
      &&new URL(page.url()).searchParams.get('view')==='truth-seo'
      &&new URL(page.url()).searchParams.get('tab')===null,
      'Search & Evidence tile target migrates to the canonical Proof Search Console panel');
    await page.goto(baseUrl+'/control-room/search-evidence.html',{waitUntil:'load'});
    await page.locator('[data-truth-screen] h2').filter({hasText:/^Search Console · /}).waitFor({state:'visible'});
    assert(new URL(page.url()).searchParams.get('view')==='truth-seo',
      'search-evidence.html compatibility alias lands on the canonical Search Console panel');
    await noOverflow(page,'mobile Proof Search Console');
  });
  assert(pageErrors.length===0,'no unexpected JS exceptions on mobile: '+JSON.stringify(pageErrors));
  server.close();
}

console.log('\n[3] Desktop 1440 Home proof');
{
  const {server,baseUrl}=await startServer('full');
  const {pageErrors,consoleErrors}=await withPage(browser,{width:1440,height:960},async(page)=>{
    await page.goto(baseUrl+'/control-room/',{waitUntil:'load'});
    await page.waitForSelector('.founder-home-grid',{state:'visible'});
    await noOverflow(page,'desktop 1440');
    await page.screenshot({path:join(OUT_DIR,'founder-home-desktop-1440.png'),fullPage:true});
  });
  assert(pageErrors.length===0,'no JS exceptions at 1440: '+JSON.stringify(pageErrors));
  assert(consoleErrors.length===0,'no console errors at 1440: '+JSON.stringify(consoleErrors));
  server.close();
}

console.log('\n[4] Unavailable L99 remains unavailable, not launch-ready');
{
  const {server,baseUrl}=await startServer('l99-down');
  const {pageErrors}=await withPage(browser,{width:1280,height:900},async(page)=>{
    await page.goto(baseUrl+'/control-room/',{waitUntil:'load'});
    await page.waitForSelector('.founder-home-grid',{state:'visible'});
    await page.locator('.founder-screen-nav button').filter({hasText:/^Chief$/}).click();
    await page.waitForSelector('.founder-screen-intro',{state:'visible'});
    const response=await page.request.get(baseUrl+'/l99/status');
    assert(response.status()===503,'L99 down is HTTP 503, never a synthetic readiness pass');
  });
  assert(pageErrors.length===0,'no JS exceptions when L99 is down: '+JSON.stringify(pageErrors));
  server.close();
}

console.log('\n[5] Missing essential reads never become observed zero');
{
  const {server,baseUrl}=await startServer('reads-down');
  const {pageErrors}=await withPage(browser,{width:1280,height:720},async(page)=>{
    await page.goto(baseUrl+'/control-room/',{waitUntil:'load'});
    await page.waitForSelector('.founder-home-dashboard > .error',{state:'visible'});
    const text=await page.locator('.founder-home-dashboard > .error').innerText();
    assert(text.includes('Home reality could not be established')&&text.includes('HTTP 503'),
      'Home visibly labels the missing data instead of showing an invented count');
    assert((await page.locator('.founder-home-card').count())===0,
      'no observed metric is fabricated after a failed essential read');
  });
  assert(pageErrors.length===0,'no JS exceptions during read failure: '+JSON.stringify(pageErrors));
  server.close();
}

console.log('\n[Chat scroll] Phone follows sent messages and lets founders reread');
{
  const {server,baseUrl}=await startServer('full');
  const {pageErrors}=await withPage(browser,{width:390,height:844},async(page)=>{
    const composer=page.locator('[data-founder-chat-input]');
    const thread=page.getByRole('region',{name:'Council conversation'});
    const replies=thread.locator('[data-role="council"]');
    const latest=page.getByRole('button',{name:'New Council reply'});
    const send=async (text)=>{
      await composer.fill(text);
      await page.locator('[data-founder-chat-send]').click();
    };
    const afterPaint=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const atBottom=()=>page.waitForFunction(()=>{
      const el=document.querySelector('[data-founder-chat-thread]');
      return el?.clientHeight>0 && el.scrollHeight-el.clientHeight-el.scrollTop<3;
    },null,{timeout:2500}).then(()=>true,()=>false);
    const longMessage='Confirm the acceptance criteria before proposing any changes. '.repeat(21);

    await page.goto(baseUrl+'/control-room/',{waitUntil:'load'});
    await send('First: '+longMessage);
    await replies.first().waitFor();
    assert(await atBottom(),'phone follows the first reply when the transcript overflows');
    await send('Second: '+longMessage);
    await replies.nth(1).waitFor();
    assert(await atBottom(),'phone follows subsequent replies without jumping to the first message');

    let releaseReply;
    const pendingReply=new Promise(resolve=>{releaseReply=resolve;});
    await page.route('**/missions/chat-mission-1/council/run',async(route)=>{
      await pendingReply;
      await route.continue();
    });
    await send('Third: '+longMessage);
    await thread.getByText('Waiting for Council…',{exact:true}).waitFor();
    assert(await atBottom(),'a new send brings the real pending Council status into view');
    const guide=page.locator('[data-companion-state="waiting"]');
    await guide.waitFor();
    const spriteMotion=()=>page.locator('[data-companion-state="waiting"]').evaluate(el=>Array.from(el.querySelectorAll('.fcr-companion-art > span')).map(node=>getComputedStyle(node).animationName));
    assert(await guide.getByText('Vesper · Atlas guide',{exact:true}).isVisible(),'Original electric-blue Vesper is the Atlas guide');
    assert(await guide.getByText('Waiting for Council reply',{exact:true}).isVisible(),'Vesper reflects actual pending Council request');
    assert(JSON.stringify(await spriteMotion())===JSON.stringify(['fcr-vesper-flutter']),'Exact Vesper sprite animation runs while request is pending');
    assert(await guide.locator('.fcr-vesper-sprite').evaluate(el=>getComputedStyle(el).backgroundImage.includes('/assets/vesper-sprite.webp')),'Vesper original blue sprite is mounted');
    assert(await guide.locator('.fcr-mcallea-flight').count()===0,'McAllea is not rendered inside FCR');
    const actualArt=await page.evaluate(async()=>Promise.all(['/control-room/assets/vesper-sprite.webp'].map(async src=>{const image=new Image();image.src=src;await image.decode();return [image.naturalWidth,image.naturalHeight];})));
    assert(JSON.stringify(actualArt)===JSON.stringify([[320,40]]),'Vesper source sprite decodes at verified original dimensions');
    const motion=page.getByRole('button',{name:'Pause companion animation'});
    await motion.click();
    assert(JSON.stringify(await spriteMotion())===JSON.stringify(['none']),'Manual pause stops Vesper animation');
    assert(await motion.getAttribute('aria-pressed')==='true','Founder can pause companion motion');
    await guide.screenshot({path:join(OUT_DIR,'vesper-atlas-local-pending.png')});
    await motion.click();
    await page.emulateMedia({reducedMotion:'reduce'});
    assert(JSON.stringify(await spriteMotion())===JSON.stringify(['none']),'Reduced-motion disables Vesper animation');
    assert(!(await motion.isVisible()),'System reduced motion keeps the original static sprite without an override');
    await page.emulateMedia({reducedMotion:'no-preference'});
    assert(JSON.stringify(await spriteMotion())===JSON.stringify(['fcr-vesper-flutter']),'Restoring system motion preference resumes only pending sprite animation');
    await thread.evaluate(el=>{el.focus({preventScroll:true});el.scrollTop=48;});
    releaseReply();
    await replies.nth(2).waitFor();
    assert(await page.locator('[data-companion-state="reply"]').isVisible(),'Only the established readable Council reply changes Vesper to reply received');
    assert(await page.locator('[data-companion-busy="true"]').count()===0,'No pending animation after the request settled');
    assert(await page.locator('[data-companion-state="reply"] .fcr-companion-art > span').evaluateAll(els=>els.every(el=>getComputedStyle(el).animationName==='none')),'The original sprite remains still after the real reply');
    await afterPaint();
    assert(await thread.evaluate(el=>Math.abs(el.scrollTop-48)<3 && document.activeElement===el),
      'a reply preserves reading position and transcript focus when the founder scrolls up');
    assert(await latest.isVisible(),'a real unread Council reply shows a jump button');
    if (await latest.isVisible()) {
      await latest.click();
      assert(await atBottom() && !(await latest.isVisible()),'jump button reveals the reply and clears itself');
      assert(await thread.evaluate(el=>document.activeElement===el),'jump returns keyboard focus to the thread');
    }

    await page.locator('[data-founder-chat-new]').click();
    assert(await replies.count()===0 && !(await latest.isVisible()),'new thread resets both messages and unread state');
  });
  assert(pageErrors.length===0,'no JS errors during mobile thread interaction: '+JSON.stringify(pageErrors));
  server.close();
}

console.log('\n[6] Founder Chat routes intent into one proposed mission and bounded Council reasoning');
{
  const {server,baseUrl}=await startServer('full');
  const {pageErrors,consoleErrors}=await withPage(browser,{width:1280,height:900},async(page)=>{
    const writes=[];
    page.on('request',(request)=>{
      if(request.method()!=='POST')return;
      const pathname=new URL(request.url()).pathname;
      if(!/\/missions(?:\/|$)/.test(pathname))return;
      let body=null;
      try{body=request.postDataJSON();}catch{}
      writes.push({pathname,body});
    });

    await page.goto(baseUrl+'/control-room/',{waitUntil:'load'});
    await page.waitForSelector('[data-founder-chat]',{state:'visible'});
    await page.selectOption('[data-founder-chat-project]','sekret-bip');
    assert(!(await page.locator('[data-founder-coverage-refresh]').isVisible()),
      'Task evidence is out of the way until the founder opens it');
    await page.getByText('Task evidence',{exact:true}).click();
    await page.click('[data-founder-coverage-refresh]');
    await page.waitForSelector('[data-founder-task-progress] progress[value="50"]');
    const coverageText=await page.locator('[data-founder-coverage]').innerText();
    assert(coverageText.includes('fixture-open') && coverageText.includes('50% recorded') && coverageText.includes('fixture-stale') && coverageText.includes('Unknown recorded'),'coverage renders recorded and unknown evidence honestly');
    assert(!coverageText.includes('fixture-archived'),'closed tasks leave active view without removing receipts');
    await page.getByText('Task evidence',{exact:true}).click();
    await page.fill('[data-founder-chat-input]','Repair signup without widening authority');
    await page.click('[data-founder-chat-send]');
    await page.waitForFunction(()=>document.querySelector('[data-founder-chat-send]')?.disabled===true);
    assert(await page.locator('[data-founder-chat-project]').isDisabled(),
      'project selector locks while a chat turn is pending');
    assert(await page.locator('[data-founder-chat-new]').isDisabled(),
      'new-thread control locks while a chat turn is pending');
    await page.waitForFunction(()=>document.querySelectorAll('[data-founder-chat-message][data-role="council"]').length===1);

    assert(await page.getByRole('region',{name:'Council conversation'}).evaluate(el=>getComputedStyle(el).overflowY==='auto'),
      'Council uses a keyboard-focusable scrolling conversation');
    assert(await page.locator('[data-founder-chat-message][data-role="council"] .council-chat-dot').count()===1,
      'Council reply uses the Council-specific visual indicator');
    const thread=await page.locator('[data-founder-chat-thread]').innerText();
    assert(thread.includes('Repair signup without widening authority'),'Founder Chat keeps the founder turn visible');
    assert(thread.includes('Smallest next move: inspect the signup flow before proposing a patch.'),'Founder Chat renders the Council outcome');
    if (process.env.FCR_CHAT_PREVIEW_DIR) {
      await page.locator('.founder-home > [data-home-founder-chat]').screenshot({
        path: process.env.FCR_CHAT_PREVIEW_DIR + '/FCR-Council-Glass-Desktop.png',
        animations: 'disabled',
      });
      const viewport = page.viewportSize();
      await page.setViewportSize({width:390,height:844});
      await page.locator('.founder-home > [data-home-founder-chat]').screenshot({
        path: process.env.FCR_CHAT_PREVIEW_DIR + '/FCR-Council-Glass-Phone.png',
        animations: 'disabled',
      });
      if (viewport) await page.setViewportSize(viewport);
    }


    const missionWrites=()=>writes.filter((write)=>/^\/projects\/[^/]+\/missions$/.test(write.pathname));
    const councilWrites=()=>writes.filter((write)=>write.pathname==='/missions/chat-mission-1/council/run');
    assert(missionWrites().length===1,'first chat turn creates exactly one proposed mission');
    assert(Array.isArray(missionWrites()[0]?.body?.requiredChecks)&&missionWrites()[0].body.requiredChecks.length===0,
      'chat-created mission has no automatic proof checks and cannot self-advance');
    assert(missionWrites()[0]?.body?.riskLevel==='high','chat-created mission inherits the selected project risk');
    assert(councilWrites().length===1,'first chat turn calls the existing mission Council route once');
    assert(councilWrites()[0]?.body?.capability==='propose'&&councilWrites()[0]?.body?.sensitivity==='internal',
      'chat Council turn is proposal-only and internal');
    assert(councilWrites()[0]?.body?.sourceRef==='control-room:founder-chat:chat-mission-1',
      'chat Council receipt is bound to the thread mission');
    const boundary=await page.locator('[data-founder-chat-boundary]').innerText();
    assert(/never grants merge, deploy, provider-write, spend, publish/i.test(boundary),
      'chat makes the execution-authority boundary visible');

    await page.fill('[data-founder-chat-input]','What proof should I collect first?');
    await page.click('[data-founder-chat-send]');
    await page.waitForFunction(()=>document.querySelectorAll('[data-founder-chat-message][data-role="council"]').length===2);
    assert(missionWrites().length===1,'second chat turn reuses the same mission instead of creating a duplicate');
    assert(councilWrites().length===2,'second chat turn continues reasoning through the same mission Council route');

    await page.locator('.founder-screen-nav button').filter({hasText:/^Control$/}).click();
    await page.locator('[data-control-view=work]').click();
    await page.locator('#mission-lanes .card[data-id="m-1"]').click();
    await page.waitForFunction(()=>document.querySelector('#mission-detail')?.dataset?.missionId==='m-1');
    assert((await page.locator('#mission-detail').innerText()).includes('Review Bip partnership proposal'),
      'a different mission can already be selected before returning to Founder Chat');

    await page.locator('.founder-screen-nav button').filter({hasText:/^Home$/}).click();
    await page.waitForSelector('[data-founder-chat]',{state:'visible'});
    await page.click('[data-founder-chat-mission]');
    await page.waitForFunction(()=> {
      const url=new URL(window.location.href);
      return url.searchParams.get('screen')==='control'
        && url.searchParams.get('view')==='work'
        && document.querySelector('#mission-detail')?.dataset?.missionId==='chat-mission-1';
    });
    assert((await page.locator('#mission-detail').innerText()).includes('Founder chat fixture'),
      'Open thread mission replaces a stale mission selection with the exact chat mission in Control / Work');
    const fastlaneForm = page.locator('#fastlane-form');
    assert(await fastlaneForm.count() === 1, 'selected mission exposes an explicit Fastlane advisory panel');
    assert((await page.locator('[data-fastlane-boundary]').innerText()).includes('remain PENDING'),
      'Fastlane UI makes the no-execution and pending-acceptance boundary visible');
    const fastlaneWrites = () => writes.filter((write) => write.pathname === '/missions/chat-mission-1/council/fastlane');
    await page.locator('#fastlane-form input[name="participants"][value="gemini"]').check();
    await page.locator('#fastlane-form input[name="participants"][value="perplexity"]').check();
    await page.locator('#fastlane-form input[name="participants"][value="deepseek"]').check();
    await page.locator('#fastlane-form button[type="submit"]').click();
    await page.waitForFunction(() => document.body.innerText.includes('Choose 2 to 4 Council peers for Fastlane.'));
    assert(fastlaneWrites().length === 0, 'Fastlane rejects more than four seats before making a request');
    await page.fill('#fastlane-form textarea[name="goal"]', 'Review the proposed Bip partnership mission and identify missing evidence.');
    await page.locator('#fastlane-form button[type="submit"]').click();
    await page.waitForFunction(() => document.body.innerText.includes('Fastlane advisory review saved (awaiting_acceptance).'));
    assert(fastlaneWrites().length === 1, 'Fastlane submits exactly one explicit advisory request');
    assert(fastlaneWrites()[0]?.body?.mode === 'fastlane' && fastlaneWrites()[0]?.body?.sensitivity === 'internal',
      'Fastlane request is explicit and internal');
    assert(fastlaneWrites()[0]?.body?.participants?.length === 2 &&
      fastlaneWrites()[0]?.body?.participants?.includes('codex') && fastlaneWrites()[0]?.body?.participants?.includes('claude-code'),
      'Fastlane uses the two selected default peer seats after validation');
    assert(fastlaneWrites()[0]?.body?.sourceRef === 'control-room:mission-fastlane:chat-mission-1',
      'Fastlane receipt is bound to the exact mission');
    assert((await page.locator('#mission-detail').innerText()).includes('task proposals remain PENDING'),
      'successful Fastlane response reports pending acceptance, not task execution');
    await page.screenshot({path:join(OUT_DIR,'fastlane-mission-detail.png'),fullPage:true});
    await noOverflow(page,'Founder Chat desktop');
  });
  assert(pageErrors.length===0,'Founder Chat has no JS exceptions: '+JSON.stringify(pageErrors));
  assert(consoleErrors.length===0,'Founder Chat has no console errors: '+JSON.stringify(consoleErrors));
  server.close();
}

console.log('\n[7] Founder Chat failures remain visible on five-screen Home');
{
  const {server,baseUrl}=await startServer('chat-down');
  const {pageErrors}=await withPage(browser,{width:1280,height:900},async(page)=>{
    await page.goto(baseUrl+'/control-room/',{waitUntil:'load'});
    await page.waitForSelector('[data-founder-chat]',{state:'visible'});
    await page.selectOption('[data-founder-chat-project]','sekret-bip');
    await page.fill('[data-founder-chat-input]','Test visible failure');
    await page.click('[data-founder-chat-send]');
    await page.waitForSelector('[data-founder-chat-feedback]',{state:'visible'});
    assert((await page.locator('[data-founder-chat-feedback]').innerText()).includes('Council unavailable'),
      'chat API failure is relocated beside visible Founder Chat instead of remaining in hidden legacy content');
    assert(await page.locator('[data-companion-state="attention"]').isVisible(),'Failure remains an attention state, never a success animation');
    assert(await page.locator('[data-companion-busy="true"]').count()===0,'Failure ends companion motion');
  });
  assert(pageErrors.length===0,'Founder Chat failure path has no JS exceptions: '+JSON.stringify(pageErrors));
  server.close();
}

console.log('\n[8] Signed-out founder cannot view private screens');
{
  const {server,baseUrl}=await startServer('signed-out');
  const {pageErrors}=await withPage(browser,{width:1280,height:900},async(page)=>{
    await page.goto(baseUrl+'/control-room/',{waitUntil:'load'});
    await page.waitForSelector('#magic-link-form',{timeout:10000});
    assert((await page.locator('.sign-in-card h2').innerText())==='Founder Control Room',
      'real sign-in card remains the only entry path');
    assert((await page.locator('.founder-screen-nav').count())===0
      &&(await page.locator('.founder-home').count())===0,
      'private navigation is never rendered for signed-out visitors');
    assert(await page.locator('[data-companion-state]').count()===0,'Private FCR companion is not mounted on the sign-in screen');
    await page.screenshot({path:join(OUT_DIR,'founder-home-signed-out.png'),fullPage:true});
  });
  assert(pageErrors.length===0,'no JS exceptions signed-out: '+JSON.stringify(pageErrors));
  server.close();
}


console.log('\n[9] PromptOS sends a founder-authenticated proposal through FCR to Chief without granting authority');
{
  const {server,baseUrl,promptOsCommandIntakeRequests}=await startServer('full');
  for (const viewport of [{width:1280,height:900},{width:390,height:844}]) {
    const priorCount=promptOsCommandIntakeRequests.length;
    const {pageErrors,consoleErrors}=await withPage(browser,viewport,async(page)=>{
      await page.goto(baseUrl+'/control-room/',{waitUntil:'load'});
      await page.waitForSelector('.founder-home-grid',{state:'visible'});
      await page.locator('.founder-screen-nav button').filter({hasText:/^PromptOS$/}).click();
      await page.waitForSelector('#promptos-command-intake-form',{state:'visible'});
      assert(promptOsCommandIntakeRequests.length===priorCount,'opening PromptOS never sends an intake automatically');
      const intent = {
        schema: 'promptos/public-command-intent@v1',
        command: { id: 'ai-mastery-v6', token: '/ai-mastery-v6', category: 'ai-mastery', label: 'AI Mastery V6' },
        arguments: 'Mode: workflow-optimizer. Outcome: connect the PromptOS V6 workflow to Chief.',
        project: 'promptos',
        capabilityId: 'ai-mastery-v6',
        route: { owner: 'promptos', reasoningPlane: 'chief-ai-machine', specialistProduct: 'promptos', authorityPlane: 'founder-control-room' },
        authorityCeiling: 'advisory-only',
        execution: { status: 'not-executed', mutationAuthorized: false },
        evidence: { contract: 'current-authority', staleOnStateChange: true },
        catalogQuery: 'AI Mastery V6 workflow-optimizer',
      };
      await page.locator('#promptos-command-intent-json').fill(JSON.stringify({intent}));
      await page.locator('#promptos-command-intake-form button[type=submit]').click();
      await page.waitForFunction(()=>document.querySelector('#promptos-command-intake-result')?.textContent.includes('chief-ai-machine'));
      const result=await page.locator('#promptos-command-intake-result').innerText();
      assert(result.includes('proposalOnly')&&result.includes('authorityState')&&result.includes('unresolved'),
        'FCR displays the returned Chief proposal-only intake and unresolved authority state');
      assert(result.includes('executionAuthorized')&&result.includes('false'),
        'FCR visibly preserves the no-execution boundary');
      assert(await page.locator('#copy-promptos-command-intake').isEnabled(),
        'FCR exposes the returned intake for transfer back to PromptOS V6');
      await page.screenshot({path:join(OUT_DIR,'promptos-chief-intake-success-'+viewport.width+'.png'),fullPage:true});
      // A response claiming execution authority must never be retained or copied.
      await page.locator('#promptos-command-intent-json').fill(JSON.stringify({intent}));
      await page.locator('#promptos-command-intake-form button[type=submit]').click();
      await page.getByText('FCR/Chief response did not preserve the proposal-only authority boundary.', {exact:true}).waitFor({state:'visible'});
      await page.waitForFunction(()=>document.querySelector('#promptos-command-intake-result')?.textContent.includes('No Chief/FCR command intake received'));
      assert(await page.locator('#copy-promptos-command-intake').isDisabled(),
        'unsafe Chief response clears the prior proposal and cannot be copied');
      assert(promptOsCommandIntakeRequests.length===priorCount+2,'unsafe response fixture was actually requested');
      // Restore a valid proposal so malformed input still proves stale-result clearing.
      await page.locator('#promptos-command-intent-json').fill(JSON.stringify({intent}));
      await page.locator('#promptos-command-intake-form button[type=submit]').click();
      await page.waitForFunction(()=>document.querySelector('#promptos-command-intake-result')?.textContent.includes('chief-ai-machine'));
      assert(await page.locator('#copy-promptos-command-intake').isEnabled(),'valid proposal is available again');
      const submittedCount=promptOsCommandIntakeRequests.length;
      await page.locator('#promptos-command-intent-json').fill('{not-json');
      await page.locator('#promptos-command-intake-form button[type=submit]').click();
      await page.waitForFunction(()=>document.querySelector('#promptos-command-intake-result')?.textContent.includes('No Chief/FCR command intake received'));
      assert(promptOsCommandIntakeRequests.length===submittedCount,'malformed JSON never reaches the Chief intake route');
      assert(await page.locator('#copy-promptos-command-intake').isDisabled(),'malformed JSON clears the previous copyable proposal');
      await noOverflow(page,'PromptOS Chief intake '+viewport.width);
      await page.screenshot({path:join(OUT_DIR,'promptos-chief-intake-'+viewport.width+'.png'),fullPage:true});
    });
    assert(pageErrors.length===0,'PromptOS Chief intake has no JS exceptions at '+viewport.width+': '+JSON.stringify(pageErrors));
    assert(consoleErrors.length===0,'PromptOS Chief intake has no console errors at '+viewport.width+': '+JSON.stringify(consoleErrors));
  }
  assert(promptOsCommandIntakeRequests.length===6,'desktop and mobile each submit two valid and one unsafe-response command-intake request');
  for (const request of promptOsCommandIntakeRequests) {
    assert(Object.keys(request).join(',')==='intent','FCR sends only the intent envelope to its existing Chief RPC route');
    assert(request.intent.schema==='promptos/public-command-intent@v1','FCR receives the established PromptOS command contract');
    assert(request.intent.command?.id==='ai-mastery-v6'&&request.intent.command?.token==='/ai-mastery-v6','FCR receives the bounded AI Mastery V6 command identity');
    assert(request.intent.project==='promptos'&&request.intent.route?.specialistProduct==='promptos','FCR receives matching project and specialist routing');
    assert(request.intent.route?.owner==='promptos'&&request.intent.route?.reasoningPlane==='chief-ai-machine'&&request.intent.route?.authorityPlane==='founder-control-room','FCR receives the canonical three-plane routing contract');
    assert(request.intent.authorityCeiling==='advisory-only'&&request.intent.execution.mutationAuthorized===false,
      'FCR receives advisory-only, unexecuted PromptOS intent');
  }
  server.close();
}

await browser.close();

if (failures > 0) {
  console.error(`\n${failures} assertion(s) failed`);
  process.exit(1);
}
console.log('\nFounder Home dashboard proof: all assertions passed');
