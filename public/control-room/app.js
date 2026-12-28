// Founder Control Room — single-page app.
//
// No build step, no framework, no external dependency. Talks only to this
// same Express server's founder-gated JSON API. Session tokens live in
// sessionStorage (cleared when the tab closes) and are only ever placed
// there from the URL *fragment* that /auth/callback redirects to — never
// from a query string or server-rendered value — so they never touch
// server logs or land in browser history via a referrer header.

const STORAGE_KEY = 'fcr_session';
const root = document.getElementById('root');
let proofGateIdentityGeneration = 0;
let proofGateSelectionGeneration = 0;

const state = {
  session: null,
  tab: 'home',
  projects: [],
  selectedProjectSlug: null,
  selectedProject: null,
  projectFiles: { ref: null, path: '', entries: [] },
  projectReleases: [],
  projectConnections: [],
  missions: [],
  activity: [],
  selectedMissionId: null,
  missionFiles: { path: '', content: '', dirty: false },
  missionCouncil: [],
  missionFastlaneReadiness: null,
  missionRuns: [],
  missionCosts: null,
  l99: null,
  terminal: { projectSlug: null, commands: [], selectedCommandId: null, lastRun: null },
  promptTemplates: [],
  selectedTemplateId: null,
  selectedTemplate: null,
  promptosCommandIntake: null,
  costs: null,
  agents: [],
  authorityLevels: [],
  companionMotionPaused: false, // transient preference; no storage or tracking
  founderChat: {
    projectSlug: null,
    missionId: null,
    messages: [],
    error: null,
    sending: false,
  },
  banner: null, // { kind: 'error'|'notice', text }
  // Per-read truth for the Home KPIs: 'pending' until a load settles, then
  // 'ok' or 'failed'. An empty array is only "0" once its read succeeded.
  reads: { projects: 'pending', missions: 'pending', activity: 'pending', costs: 'pending' },
};

/** Runs a loader and records whether its read succeeded, without swallowing the error. */
async function trackedRead(key, load) {
  try {
    await load();
    state.reads[key] = 'ok';
  } catch (err) {
    state.reads[key] = 'failed';
    throw err;
  }
}

/** Renders a <datalist> of registered multitool agents — free text still allowed, per the API. */
function agentDatalist(id) {
  return `<datalist id="${id}">${state.agents.map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.label)}</option>`).join('')}</datalist>`;
}

// ─── session plumbing ────────────────────────────────────────────────────────

function loadSession() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSession(session) {
  proofGateIdentityGeneration += 1;
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  state.session = session;
}

function clearSession() {
  proofGateIdentityGeneration += 1;
  sessionStorage.removeItem(STORAGE_KEY);
  state.session = null;
  state.founderChat.coverage = null;
  state.companionMotionPaused = false;
}

/** Reads a session handed off in the URL fragment by GET /auth/callback, then strips it. */
function consumeHashSession() {
  if (!location.hash || location.hash.length < 2) return false;
  const params = new URLSearchParams(location.hash.slice(1));
  const accessToken = params.get('access_token');
  if (!accessToken) return false;

  saveSession({
    access_token: accessToken,
    refresh_token: params.get('refresh_token') ?? '',
    expires_at: Number(params.get('expires_at') ?? 0) || null,
    email: params.get('email') ?? '',
  });

  history.replaceState(null, '', location.pathname + location.search);
  return true;
}

// ─── API helper ──────────────────────────────────────────────────────────────

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers ?? {}) };
  if (state.session?.access_token) {
    headers.Authorization = `Bearer ${state.session.access_token}`;
  }

  const res = await fetch(path, { ...opts, headers });
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const body = isJson ? await res.json().catch(() => null) : null;

  if (res.status === 401) {
    clearSession();
    render();
    throw new Error(body?.error ?? 'Session expired — please sign in again.');
  }

  if (!res.ok) {
    const err = new Error(body?.error ?? `Request failed (${res.status})`);
    err.code = body?.code;
    if (res.status === 424 && body?.code === 'council_round_interrupted' && body?.ruling?.verdict === 'HOLD') err.councilHold = true;
    throw err;
  }

  return body;
}

function setBanner(kind, text) {
  state.banner = text ? { kind, text } : null;
}

async function guarded(action) {
  try {
    setBanner(null);
    await action();
  } catch (err) {
    setBanner('error', err instanceof Error ? err.message : String(err));
  }
  render();
}

// ─── small utilities ─────────────────────────────────────────────────────────

// Pending patch-commit intents, one per mission: the payload the key was minted
// for. The key is a random UUID per payload — no hash, so two different payloads
// can never share a key and collide on the server's ledger.
const patchCommitIntents = new Map();

function patchIntentFor(missionId, payload) {
  const current = patchCommitIntents.get(missionId);
  if (current && current.payload === payload) return current;
  const next = { payload, key: `${missionId}-patch-${crypto.randomUUID()}` };
  patchCommitIntents.set(missionId, next);
  return next;
}

// Server rejection codes that permanently poison an idempotency key. A retry
// must mint a fresh key instead of looping on the dead one.
// ACTION_ALREADY_PENDING is deliberately absent: the reservation exists, and a
// new key would double-commit.
const POISONED_KEY_CODES = new Set([
  'ACTION_PREVIOUSLY_FAILED',
  'IDEMPOTENCY_SCOPE_MISMATCH',
  'PATCH_COMMIT_FAILED',
]);

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/**
 * Renders risk_level (low/medium/high — see supabase/migrations/0001_init.sql)
 * with the same .badge ok/warn/danger treatment already used for release and
 * connection status in this file, instead of the bare risk word.
 */
const RISK_BADGE_TONE = { low: 'ok', medium: 'warn', high: 'danger' };
function riskBadge(riskLevel) {
  const tone = RISK_BADGE_TONE[riskLevel] ?? '';
  return `<span class="badge ${tone}">${escapeHtml(riskLevel)} risk</span>`;
}

/**
 * Parses an HTML string into a DocumentFragment so every top-level sibling
 * survives appendChild — not just the first one. Templates in this file
 * routinely have multiple top-level panels (e.g. a form panel + a list
 * panel + a hidden detail panel); returning only firstElementChild here
 * silently dropped the rest, which no vitest/supertest test could ever
 * catch since none of them render into a real DOM. Caught by e2e/run.mjs.
 */
function el(html) {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content;
}

function on(selector, event, handler) {
  root.querySelectorAll(selector).forEach((node) => node.addEventListener(event, handler));
}

function formValues(form) {
  return Object.fromEntries(new FormData(form).entries());
}

/** Drops blank string fields so an empty optional input means "unset", not "set to ''". */
function withoutBlanks(values) {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''));
}

// ─── render: sign-in ─────────────────────────────────────────────────────────

function renderSignIn() {
  root.innerHTML = '';
  root.appendChild(el(`
    <div class="sign-in-wrap">
      <div class="panel sign-in-card">
        <h2>Founder Control Room</h2>
        <p class="muted">Sign in with your founder email. If it's on the allowlist, a magic link will be emailed to you.</p>
        <form id="magic-link-form">
          <label>Email</label>
          <input type="email" name="email" required placeholder="founder@example.com" />
          <div style="margin-top:0.75rem"><button class="primary" type="submit">Send magic link</button></div>
        </form>
        ${state.banner ? `<p class="${state.banner.kind === 'error' ? 'error' : 'notice'}">${escapeHtml(state.banner.text)}</p>` : ''}
      </div>
    </div>
  `));

  root.querySelector('#magic-link-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const { email } = formValues(e.target);
    guarded(async () => {
      await api('/auth/magic-link', { method: 'POST', body: JSON.stringify({ email }) });
      setBanner('notice', 'If that email is allowlisted, check your inbox for a magic link.');
    });
  });
}

// ─── render: shell ───────────────────────────────────────────────────────────

// Tab ids are a stable contract: stack-router.js deep-links `?tab=<id>` through
// `.tabs button[data-tab]` and the e2e harness clicks the same selectors. Only
// the visible labels and the surrounding shell are presentation.
const TABS = [
  ['home', 'Home', '⌂'],
  ['projects', 'Portfolio', '◫'],
  ['missions', 'Missions', '⟁'],
  ['activity', 'Signals', '◉'],
  ['l99', 'Proof · L99', '✓'],
  ['promptos', 'PromptOS', '✎'],
  ['analytics', 'Spend', '$'],
  ['terminal', 'Terminal', '>_'],
];

// Sibling Control Room surfaces that ship as their own pages. Plain links —
// they are deliberately not `.tabs button[data-tab]` so the tab router never
// treats them as in-app tabs.
const SURFACE_LINKS = [
  ['Build · GitHub', '/control-room/github-workspace.html'],
  ['Content', '/control-room/content-manager.html'],
  ['Automation', '/control-room/command-bridge.html'],
  ['Integrations', '/control-room/plugin-center.html'],
  ['Security', '/control-room/security.html'],
  ['QuickScan', '/control-room/quickscan.html'],
  ['Evidence trust', '/control-room/evidence-trust.html'],
  ['Johnstown pilot', '/control-room/johnstown-ai-pilot.html'],
];

// Proof evidence is an ephemeral, view-scoped draft, never account storage or
// authorization. A shell refresh may replace the DOM while the founder types.
const proofGateFields = ['gateId', 'filesChanged', 'checksRun', 'behaviorChanged', 'securityImpact', 'deploymentImpact', 'rollbackPath'];
const proofGateScopes = new WeakMap();
function proofGateScope(mission) {
  return {
    identityGeneration: proofGateIdentityGeneration,
    selectionGeneration: proofGateSelectionGeneration,
    missionId: mission.id,
    status: mission.status,
    branch: mission.branch_ref ?? null,
    head: mission.policy_snapshot?.expectedHeadSha ?? null,
  };
}
function sameProofGateScope(a, b) {
  return Boolean(a && b && a.identityGeneration === b.identityGeneration &&
    a.selectionGeneration === b.selectionGeneration && a.missionId === b.missionId && a.status === b.status && a.branch === b.branch &&
    a.head === b.head);
}
function activeProofGateForm(scope) {
  if (!state.session || state.tab !== 'missions') return null;
  const mission = state.missions.find(item => item.id === state.selectedMissionId);
  const form = root.querySelector('#proof-gate-form');
  return mission && form?.isConnected && sameProofGateScope(scope, proofGateScope(mission)) &&
    sameProofGateScope(scope, proofGateScopes.get(form)) ? form : null;
}
function proofGateValues(form) {
  return Object.fromEntries(proofGateFields.map(name => [name, form.elements.namedItem(name)?.value]));
}
function captureProofGateDraft() {
  const scope = proofGateScopes.get(root.querySelector('#proof-gate-form'));
  const form = activeProofGateForm(scope);
  if (!form) return null;
  const values = proofGateValues(form);
  const active = document.activeElement;
  const focus = form.contains(active) && proofGateFields.includes(active.name) ? active.name : null;
  const selection = focus && active instanceof HTMLInputElement
    ? [active.selectionStart, active.selectionEnd, active.selectionDirection]
    : null;
  return { scope, values, focus, selection };
}
function restoreProofGateDraft(draft) {
  if (!draft) return;
  const form = activeProofGateForm(draft.scope);
  if (!form) return;
  for (const name of proofGateFields) {
    const field = form.elements.namedItem(name);
    if (field && typeof draft.values[name] === 'string') field.value = draft.values[name];
  }
  const field = draft.focus && form.elements.namedItem(draft.focus);
  if (field && document.activeElement === document.body) {
    field.focus({ preventScroll: true });
    if (draft.selection && field instanceof HTMLInputElement) field.setSelectionRange(...draft.selection);
  }
}
function clearSubmittedProofGateDraft(scope, submitted) {
  const form = activeProofGateForm(scope);
  if (!form) return;
  // A different new draft typed during the request must not be erased.
  const current = proofGateValues(form);
  if (proofGateFields.every(name => current[name] === submitted[name])) form.reset();
}

function renderShell() {
  const proofGateDraft = captureProofGateDraft();
  const chatView = captureFounderChatView();
  root.innerHTML = '';
  const shell = el(`
    <div class="shell">
      <aside class="sidebar" aria-label="Control Room navigation">
        <a class="brand-mark" href="/control-room/" aria-label="Founder Control Room home">
          <span class="brand-fcr">FCR</span>
          <small>Founder Control Room</small>
        </a>
        <nav class="tabs" aria-label="Control Room sections">
          ${TABS.map(([id, label, glyph]) => `<button type="button" data-tab="${id}" class="${state.tab === id ? 'active' : ''}"><span class="tab-glyph" aria-hidden="true">${glyph}</span><span>${label}</span></button>`).join('')}
        </nav>
        <div class="side-section" data-founder-app-nav>
          <small>In-app</small>
          <a class="side-link" href="/work.html">Discover</a>
          <a class="side-link" href="/control-room/capabilities.html">Learn</a>
          <a class="side-link" href="/control-room/?tab=home#private-messages-title">Messages</a>
          <a class="side-link" href="/control-room/plugin-center.html">Community</a>
        </div>
        <div class="side-section">
          <small>Surfaces</small>
          ${SURFACE_LINKS.map(([label, href]) => `<a class="side-link" href="${href}">${label}</a>`).join('')}
        </div>
        <div class="side-status" data-systems-truth="unknown" role="status">
          <small>Systems</small>
          <span>Not observed from this surface</span>
        </div>
      </aside>
      <div class="main">
        <div class="topbar">
          <div class="brand">Founder Control Room</div>
          <div class="topbar-tagline" aria-hidden="true">Same truth. Higher outcomes.</div>
          <div class="topbar-actions">
            <a class="capabilities-link" href="/control-room/capabilities.html">Capabilities</a>
            <span class="founder-email">${escapeHtml(state.session.email)}</span>
            <button id="sign-out">Sign out</button>
          </div>
        </div>
        <div class="content" id="tab-content"></div>
      </div>
    </div>
  `);
  root.appendChild(shell);

  root.querySelector('#sign-out').addEventListener('click', () => { clearSession(); render(); });
  root.querySelectorAll('.tabs button').forEach((btn) => {
    btn.addEventListener('click', () => { state.tab = btn.dataset.tab; render(); });
  });

  renderTabContent();
  restoreProofGateDraft(proofGateDraft);
  const thread = root.querySelector('[data-founder-chat-thread]');
  if (chatView && thread) {
    founderChatRestores.set(thread, chatView);
    const restore = () => {
      const view = founderChatRestores.get(thread);
      if (view) restoreFounderChatView(view, thread);
    };
    // Apply after the owning shell has attached the visible composer; on the
    // legacy Home, fall back to the next layout frame.
    thread.addEventListener('founder-chat-mounted', restore, {once:true});
    requestAnimationFrame(restore);
  }
}

// ─── Home tab ────────────────────────────────────────────────────────────────
//
// Every number on this surface is derived from state the API already returned
// in this session. Anything FCR does not observe is rendered as UNKNOWN or
// "Not connected" with a `data-truth` marker — never as a placeholder figure.

const IN_FLIGHT_LANES = new Set(['proposed', 'sandboxed', 'in_review', 'approved']);
const LANDED_LANES = new Set(['integrated', 'deployed']);

function greetingForNow(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function relativeTime(iso) {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return '';
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

// GET /projects and GET /l99/status write their own `*_read` audit events into
// the activity feed, so a Home load must not count itself as a live signal.
const READ_AUDIT_EVENT = /_read$/;
// Server-side windows (src/http/routes/dashboard.ts): tasks 200, activity 100.
const TASKS_WINDOW = 200;
const ACTIVITY_WINDOW = 100;

function liveSignals() {
  return state.activity.filter((ev) => !READ_AUDIT_EVENT.test(String(ev.event_type ?? '')));
}

function unknownMetric(id, label, readState, tab) {
  return { id, label, value: 'UNKNOWN', sub: readState === 'failed' ? 'read failed' : 'not read yet', truth: 'unknown', tab };
}

function homeMetrics() {
  const reads = state.reads;
  const projects = state.projects;
  const missions = state.missions;
  const inFlight = missions.filter((m) => IN_FLIGHT_LANES.has(m.status));
  const inReview = missions.filter((m) => m.status === 'in_review');
  const landed = missions.filter((m) => LANDED_LANES.has(m.status));
  const deployed = missions.filter((m) => m.status === 'deployed');
  const activeProjects = projects.filter((p) => p.status === 'active');
  const missionsCapped = missions.length >= TASKS_WINDOW ? ` · latest ${TASKS_WINDOW} only` : '';

  const signals = liveSignals();
  const signalsCapped = state.activity.length >= ACTIVITY_WINDOW;
  const latestSignal = signals[0]?.created_at ?? null;

  const l99 = state.l99;
  const l99Gates = l99 && !l99.error && Array.isArray(l99.oodaFiringOrder) ? l99.oodaFiringOrder : null;
  const l99Pass = l99Gates ? l99Gates.filter((g) => g.status === 'pass').length : 0;

  const spend = state.costs && Number.isFinite(Number(state.costs.totalUsd)) ? Number(state.costs.totalUsd) : null;

  return [
    reads.projects === 'ok'
      ? { id: 'projects', label: 'Projects', value: String(projects.length), sub: `${activeProjects.length} active`, truth: 'observed', tab: 'projects' }
      : unknownMetric('projects', 'Projects', reads.projects, 'projects'),
    reads.missions === 'ok'
      ? { id: 'missions', label: 'Missions in flight', value: String(inFlight.length), sub: `${inReview.length} in review${missionsCapped}`, truth: 'observed', tab: 'missions' }
      : unknownMetric('missions', 'Missions in flight', reads.missions, 'missions'),
    reads.missions === 'ok'
      ? { id: 'landed', label: 'Integrated', value: String(landed.length), sub: `${deployed.length} deployed${missionsCapped}`, truth: 'observed', tab: 'missions' }
      : unknownMetric('landed', 'Integrated', reads.missions, 'missions'),
    reads.activity === 'ok'
      ? { id: 'signals', label: 'Live signals', value: signalsCapped ? `${signals.length}+` : String(signals.length), sub: latestSignal ? `latest ${relativeTime(latestSignal)}${signalsCapped ? ` · latest ${ACTIVITY_WINDOW} only` : ''}` : 'none recorded', truth: 'observed', tab: 'activity' }
      : unknownMetric('signals', 'Live signals', reads.activity, 'activity'),
    l99Gates
      ? { id: 'l99', label: 'L99 gates', value: `${l99Pass}/${l99Gates.length}`, sub: l99.standaloneLaunchReady ? 'launch ready' : 'not ready yet', truth: 'observed', tab: 'l99' }
      : { id: 'l99', label: 'L99 gates', value: 'UNKNOWN', sub: l99?.error ? 'read failed' : 'not read yet', truth: 'unknown', tab: 'l99' },
    reads.costs === 'ok' && spend !== null
      ? { id: 'spend', label: 'Agent spend', value: `$${spend.toFixed(4)}`, sub: `${state.costs.byAgent?.length ?? 0} agents billed`, truth: 'observed', tab: 'analytics' }
      : unknownMetric('spend', 'Agent spend', reads.costs, 'analytics'),
    { id: 'revenue', label: 'Revenue', value: 'Not connected', sub: 'no revenue source is wired to FCR', truth: 'not-wired', href: '/control-room/plugin-center.html' },
    { id: 'community', label: 'Community', value: 'Not connected', sub: 'no community source is wired to FCR', truth: 'not-wired', href: '/control-room/plugin-center.html' },
  ];
}

const CHIEF_ROUTES = [
  ['Strategize', 'Shape the prompt', 'tab', 'promptos'],
  ['Analyze', 'Inspect a repo with GoalFix', 'href', '/control-room/goalfix.html'],
  ['Create', 'Draft in the content manager', 'href', '/control-room/content-manager.html'],
  ['Solve', 'Run a focused repair', 'href', '/control-room/goalfix.html'],
  ['Pressure-test', 'Check the L99 gates', 'tab', 'l99'],
  ['Take action', 'Open the mission board', 'tab', 'missions'],
];

const HOME_TILES = [
  ['Portfolio', 'Build what matters', 'tab', 'projects'],
  ['Missions', 'Move one thing forward', 'tab', 'missions'],
  ['Proof', 'Show what’s real', 'tab', 'l99'],
  ['Signals', 'See what changed', 'tab', 'activity'],
  ['Content', 'Ideas to impact', 'href', '/control-room/content-manager.html'],
  ['Automation', 'Do more, faster', 'href', '/control-room/command-bridge.html'],
  ['Integrations', 'Plugins and connections', 'href', '/control-room/plugin-center.html'],
  ['Security', 'Posture and receipts', 'href', '/control-room/security.html'],
  ['Search & Evidence', 'Index status and claim review', 'href', '/control-room/?tab=truth-seo'],
];

function routeMarkup(label, sub, kind, target, className) {
  const inner = `<strong>${escapeHtml(label)}</strong><span>${escapeHtml(sub)}</span>`;
  return kind === 'tab'
    ? `<button type="button" class="${className}" data-go-tab="${escapeHtml(target)}">${inner}</button>`
    : `<a class="${className}" href="${escapeHtml(target)}">${inner}</a>`;
}

function founderChatProjectSlug() {
  const current = state.founderChat.projectSlug;
  if (current && state.projects.some((project) => project.slug === current)) return current;
  const selected = state.selectedProjectSlug && state.projects.some((project) => project.slug === state.selectedProjectSlug)
    ? state.selectedProjectSlug
    : null;
  const fallback = selected
    ?? state.projects.find((project) => project.status === 'active')?.slug
    ?? state.projects[0]?.slug
    ?? null;
  state.founderChat.projectSlug = fallback;
  return fallback;
}

function founderCoverageMarkup(chat, projectSlug) {
  const project = state.projects.find(item => item.slug === projectSlug);
  const coverage = chat.coverage;
  const items = coverage?.projectSlug === projectSlug && Array.isArray(coverage.items) ? coverage.items : [];
  const active = items.filter(item => item.progress?.activeView !== false);
  return `<section aria-label="Task implementation coverage" data-founder-coverage>
    <button type="button" data-founder-coverage-refresh ${!project?.repo_identifier || chat.sending || chat.coverageLoading ? 'disabled' : ''}>Refresh task coverage</button>
    <p class="muted">${chat.coverageLoading ? 'Reading checkpoints…' : coverage?.projectSlug === projectSlug ? 'Recorded checkpoint coverage; current evidence requires revalidation.' : 'No current checkpoint read.'}</p>
    ${active.map(item => {
      const n = item.progress?.recordedPercent;
      const label = typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 99 ? n + '%' : 'Unknown';
      return `<div data-founder-task-progress><span>${escapeHtml(item.taskId)} — ${label} recorded</span> ${label !== 'Unknown' ? `<progress max="100" value="${n}" aria-label="Recorded task coverage"></progress>` : ''}</div>`;
    }).join('')}
    ${items.some(item => item.progress?.activeView === false) ? '<p class="muted">Closed receipts preserved in checkpoint history.</p>' : ''}
  </section>`;
}
async function refreshFounderCoverage() {
  const chat = state.founderChat;
  const projectSlug = founderChatProjectSlug();
  const project = state.projects.find(item => item.slug === projectSlug);
  if (!project?.repo_identifier || chat.coverageLoading) return;
  const session = state.session;
  chat.coverageLoading = true;
  chat.coverage = null;
  render();
  try {
    const query = new URLSearchParams({projectSlug,repositoryFullName:project.repo_identifier,limit:'20'});
    const result = await api('/operator/continuity?' + query);
    if (state.session === session && session && state.founderChat === chat) chat.coverage = {projectSlug,items:result?.items ?? []};
  } finally { chat.coverageLoading = false; }
}
function updateCouncilWait(chat) {
  if (!state.session || state.founderChat !== chat || !chat.sending || !chat.waitUntil) return;
  const remaining = Math.max(0, Math.ceil((chat.waitUntil - performance.now()) / 1000));
  const node = document.querySelector('[data-council-wait]');
  if (node) node.textContent = remaining ? 'Client wait budget ' + String(Math.floor(remaining/60)).padStart(2,'0') + ':' + String(remaining%60).padStart(2,'0') + ' — server ruling pending' : 'Client wait budget expired — server outcome unknown';
}
// View state belongs to this conversation only, not to account storage.
const founderChatOwners = new WeakMap();
const founderChatRestores = new WeakMap();
function founderChatAtBottom(thread) {
  return thread.scrollHeight - thread.clientHeight - thread.scrollTop <= 12;
}
function captureFounderChatView() {
  const thread = root.querySelector('[data-founder-chat-thread]');
  const chat = state.founderChat;
  if (!thread || founderChatOwners.get(thread) !== chat) return null;
  const pending = founderChatRestores.get(thread);
  // An immediate reply or dashboard load can replace this node before it ever
  // had visible layout. Inherit the last visible view, not that node's zeros.
  if (pending) return chat.followNextRender ? {...pending,follow:true} : pending;
  return {
    chat,
    top: thread.scrollTop,
    follow: chat.followNextRender || founderChatAtBottom(thread),
    focused: document.activeElement === thread,
    unread: !root.querySelector('[data-founder-chat-latest]').hidden,
    replies: thread.querySelectorAll('[data-founder-chat-message][data-role="council"]').length,
  };
}
function restoreFounderChatView(view, thread) {
  if (!thread.isConnected || !thread.clientHeight || founderChatOwners.get(thread) !== view.chat || state.founderChat !== view.chat) return;
  founderChatRestores.delete(thread);
  view.chat.followNextRender = false;
  thread.scrollTop = view.follow ? thread.scrollHeight : view.top;
  if (view.focused && document.activeElement === document.body) thread.focus({preventScroll:true});
  const replies = thread.querySelectorAll('[data-founder-chat-message][data-role="council"]').length;
  root.querySelector('[data-founder-chat-latest]').hidden =
    founderChatAtBottom(thread) || !(view.unread || replies > view.replies);
}
// Vesper is the original decorative guide for the founder-side Atlas engineering standard, not an agent or progress producer.
// Every label follows an observed local request/reply boundary.
function founderCompanionState(chat) {
  if (chat.sending) return chat.waitUntil
    ? { id: 'waiting', label: 'Waiting for Council reply', busy: true }
    : { id: 'preparing', label: 'Preparing Council request', busy: true };
  if (chat.error) return { id: 'attention', label: 'Request needs attention', busy: false };
  if (chat.messages.at(-1)?.role === 'council') return { id: 'reply', label: 'Council reply received', busy: false };
  return { id: 'idle', label: 'FCR guide', busy: false };
}
function founderCompanionMarkup(chat) {
  const guide = founderCompanionState(chat);
  const paused = state.companionMotionPaused;
  return `<div class="founder-chat-companions" data-companion-state="${guide.id}" data-companion-busy="${guide.busy}" data-companion-paused="${paused}">
    <span class="fcr-companion-art" aria-hidden="true"><span class="fcr-vesper-sprite"></span></span>
    <span class="founder-chat-companion-copy"><strong>Vesper · Atlas guide</strong><small>${guide.label}</small></span>
    ${guide.busy ? `<button type="button" class="link-button" data-companion-motion-toggle aria-label="Pause companion animation" aria-pressed="${paused}">Pause motion</button>` : ''}
  </div>`;
}
function bindFounderCompanionMotion(mount) {
  const button = mount.querySelector('[data-companion-motion-toggle]');
  const guide = mount.querySelector('[data-companion-state]');
  if (!button || !guide) return;
  button.addEventListener('click', () => {
    state.companionMotionPaused = !state.companionMotionPaused;
    guide.setAttribute('data-companion-paused', String(state.companionMotionPaused));
    button.setAttribute('aria-pressed', String(state.companionMotionPaused));
  });
}

function founderChatMarkup() {
  const projectSlug = founderChatProjectSlug();
  const projectOptions = state.projects.map((project) => `
    <option value="${escapeHtml(project.slug)}" ${project.slug === projectSlug ? 'selected' : ''}>
      ${escapeHtml(project.name)} · ${escapeHtml(project.status)}
    </option>
  `).join('');
  const councilDot = '<i class="council-chat-dot" aria-hidden="true"></i>';
  const messages = state.founderChat.messages.map((message) => `
    <div class="founder-chat-message" data-founder-chat-message data-role="${escapeHtml(message.role)}">
      <span>${message.role === 'council' ? councilDot : ''}${message.role === 'founder' ? 'You' : message.role === 'council' ? 'Council' : 'System'}</span>
      <p>${escapeHtml(message.text)}</p>
    </div>
  `).join('');

  return `
    <div class="founder-chat" data-founder-chat>
      <div class="founder-chat-toolbar">
        <label>
          <span>Project</span>
          <select data-founder-chat-project ${state.projects.length === 0 || state.founderChat.sending ? 'disabled' : ''}>
            ${projectOptions || '<option selected disabled>No projects registered</option>'}
          </select>
        </label>
        <button type="button" class="link-button" data-founder-chat-new ${state.founderChat.sending || (!state.founderChat.missionId && state.founderChat.messages.length === 0) ? 'disabled' : ''}>
          New thread
        </button>
      </div>
      ${founderCompanionMarkup(state.founderChat)}
      ${state.founderChat.sending && state.founderChat.waitUntil ? '<p data-council-wait>Client wait budget 03:00 — server ruling pending</p>' : ''}
      <div class="founder-chat-thread" data-founder-chat-thread aria-label="Council conversation" role="region" tabindex="0" aria-live="polite">
        ${messages || '<p class="founder-chat-empty">What are we moving forward?</p>'}
        ${state.founderChat.sending ? `<div class="founder-chat-message" data-role="pending" role="status"><span>Council</span><p>Waiting for Council…</p></div>` : ''}
      </div>
      <button type="button" class="link-button founder-chat-latest" data-founder-chat-latest hidden>New Council reply</button>
      <form id="founder-chat-form" class="founder-chat-form">
        <textarea name="message" data-founder-chat-input rows="2" maxlength="3000" aria-label="Message the Council" placeholder="Message the Council…" required ${projectSlug && !state.founderChat.sending ? '' : 'disabled'}></textarea>
        <button type="submit" class="primary" aria-label="Send message" data-founder-chat-send ${projectSlug && !state.founderChat.sending ? '' : 'disabled'}>
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none"><path d="M12 19V5m-6 6 6-6 6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </form>
      ${state.founderChat.error ? `<p class="error founder-chat-error" data-founder-chat-feedback>${escapeHtml(state.founderChat.error)}</p>` : ''}
      <p class="founder-chat-boundary" data-founder-chat-boundary>
        Council proposes. You decide. Chat never grants merge, deploy, provider-write, spend, publish, or other execution authority.
      </p>
      ${state.founderChat.missionId ? `<button type="button" class="founder-chat-mission" data-founder-chat-mission="${escapeHtml(state.founderChat.missionId)}">Open thread mission →</button>` : ''}
      <details class="founder-chat-evidence" data-founder-chat-evidence ${state.founderChat.evidenceOpen ? 'open' : ''}>
        <summary>Task evidence</summary>
        ${founderCoverageMarkup(state.founderChat, projectSlug)}
      </details>
    </div>
  `;
}

function founderChatReply(result) {
  const outcome = result?.conversation?.outcome;
  if (typeof outcome === 'string' && outcome.trim()) return outcome.trim();
  const hops = result?.relay?.transcript?.hops;
  const lastAnswer = Array.isArray(hops) ? hops[hops.length - 1]?.answer : null;
  if (typeof lastAnswer === 'string' && lastAnswer.trim()) return lastAnswer.trim();
  throw new Error('Council completed without a readable response.');
}

async function sendFounderChatTurn(rawMessage) {
  const message = String(rawMessage ?? '').trim();
  const chat = state.founderChat;
  if (!message || chat.sending) return;

  const projectSlug = founderChatProjectSlug();
  if (!projectSlug) throw new Error('Register a project before starting Founder Chat.');

  chat.messages.push({ role: 'founder', text: message });
  chat.error = null;
  chat.followNextRender = true;
  chat.sending = true;
  let waitTimer;
  render();

  try {
    let missionId = chat.missionId;
    if (!missionId) {
      const project = state.projects.find((item) => item.slug === projectSlug);
      const condensed = message.replace(/\s+/g, ' ');
      const title = `Founder chat · ${condensed.slice(0, 70)}${condensed.length > 70 ? '…' : ''}`;
      const created = await api(`/projects/${encodeURIComponent(projectSlug)}/missions`, {
        method: 'POST',
        body: JSON.stringify({
          title,
          description: `Founder Chat intent:\n${message}`,
          riskLevel: project?.risk_level ?? 'medium',
          requiredChecks: [],
        }),
      });
      const mission = created?.mission ?? null;
      missionId = mission?.id ?? null;
      if (!missionId) throw new Error('Founder Chat mission creation returned no mission id.');
      chat.missionId = missionId;
      if (!state.missions.some((item) => item.id === missionId)) {
        state.missions = [{ ...mission, project: { slug: projectSlug } }, ...state.missions];
      }
    }

    const seed = chat.messages
      .slice(-8)
      .map((item) => `${item.role === 'founder' ? 'Founder' : 'Council'}: ${item.text}`)
      .join('\n\n')
      .slice(-12_000);

    chat.waitUntil = performance.now() + 180000;
    render();
    updateCouncilWait(chat);
    waitTimer = setInterval(() => updateCouncilWait(chat), 250);
    const result = await api(`/missions/${encodeURIComponent(missionId)}/council/run`, {
      method: 'POST',
      body: JSON.stringify({
        goal: message,
        seed,
        capability: 'propose',
        sensitivity: 'internal',
        sourceRef: `control-room:founder-chat:${missionId}`,
      }),
    });

    if (state.founderChat === chat) {
      chat.messages.push({ role: 'council', text: founderChatReply(result) });
    }
  } catch (error) {
    if (state.founderChat === chat) {
      chat.error = error?.councilHold ? 'Council HOLD — revalidation and handoff acknowledgement required.' : error instanceof Error ? error.message : String(error);
    }
    throw error;
  } finally {
    if (waitTimer !== undefined) clearInterval(waitTimer);
    chat.waitUntil = null;
    chat.sending = false;
  }
}

function bindFounderChat(mount) {
  bindFounderCompanionMotion(mount);
  const thread = mount.querySelector('[data-founder-chat-thread]');
  const latest = mount.querySelector('[data-founder-chat-latest]');
  founderChatOwners.set(thread, state.founderChat);
  thread.addEventListener('scroll', () => {
    if (founderChatAtBottom(thread)) latest.hidden = true;
  }, {passive:true});
  latest.addEventListener('click', () => {
    thread.scrollTop = thread.scrollHeight;
    latest.hidden = true;
    thread.focus({preventScroll:true});
  });
  mount.querySelector('[data-founder-coverage-refresh]')?.addEventListener('click', () => guarded(refreshFounderCoverage));
  updateCouncilWait(state.founderChat);
  const evidence = mount.querySelector('[data-founder-chat-evidence]');
  evidence?.addEventListener('toggle', () => {
    if (evidence.isConnected) state.founderChat.evidenceOpen = evidence.open;
  });
  const projectSelect = mount.querySelector('[data-founder-chat-project]');
  projectSelect?.addEventListener('change', () => {
    state.founderChat = {
      projectSlug: projectSelect.value,
      missionId: null,
      messages: [],
      error: null,
      sending: false,
    };
    render();
  });

  mount.querySelector('[data-founder-chat-new]')?.addEventListener('click', () => {
    state.founderChat = {
      projectSlug: founderChatProjectSlug(),
      missionId: null,
      messages: [],
      error: null,
      sending: false,
    };
    render();
  });

  mount.querySelector('[data-founder-chat-mission]')?.addEventListener('click', (event) => {
    const missionId = event.currentTarget.dataset.founderChatMission;
    if (!missionId) return;
    const mission = state.missions.find((item) => item.id === missionId);
    const navigate = window.__FCR_FIVE_SCREEN_NAVIGATE__;
    if (typeof navigate === 'function') {
      navigate({
        screen: 'control',
        view: 'work',
        context: {
          projectSlug: mission?.project?.slug ?? founderChatProjectSlug(),
          missionId,
          missionTitle: mission?.title ?? null,
        },
      });
      return;
    }
    state.tab = 'missions';
    guarded(() => selectMission(missionId));
  });

  mount.querySelector('#founder-chat-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    const message = typeof values.message === 'string' ? values.message.trim() : '';
    if (!message) return;
    guarded(() => sendFounderChatTurn(message));
  });
}

function renderHomeTab(mount) {
  const metrics = homeMetrics();
  const focus = state.missions.filter((m) => IN_FLIGHT_LANES.has(m.status)).slice(0, 6);
  const signals = liveSignals().slice(0, 6);

  mount.appendChild(el(`
    <section class="home" data-home>
      <div class="hero" data-home-hero>
        <div class="hero-copy">
          <p class="hero-greeting">${escapeHtml(greetingForNow())}, founder</p>
          <h1 class="hero-title">ULTRA<span>THINK</span></h1>
          <p class="hero-tagline">Bigger thinking. Realer outcomes.</p>
          <p class="hero-lede">One command space to turn ideas into products, products into proof, and proof into lasting impact.</p>
          <div class="hero-actions">
            <button type="button" class="primary hero-cta" data-go-tab="missions">Take action →</button>
            <a class="hero-cta secondary" href="#today-focus">View focus</a>
          </div>
        </div>
        <aside class="chief" aria-labelledby="chief-heading">
          <p class="chief-kicker">Chief</p>
          <h2 id="chief-heading">Your intelligence partner</h2>
          <p class="chief-prompt">What are you trying to move forward?</p>
          <div class="chief-routes">
            ${CHIEF_ROUTES.map(([label, sub, kind, target]) => routeMarkup(label, sub, kind, target, 'chief-route')).join('')}
          </div>
        </aside>
      </div>

      <section class="panel home-founder-chat" data-home-founder-chat aria-labelledby="founder-chat-heading">
        <div class="panel-head">
          <div>
            <h2 id="founder-chat-heading">Council</h2>
          </div>
        </div>
        ${founderChatMarkup()}
      </section>

      <div class="kpi-strip" data-home-kpis>
        ${metrics.map((m) => `
          ${m.tab ? `<button type="button" class="kpi" data-kpi="${m.id}" data-truth="${m.truth}" data-go-tab="${m.tab}">` : `<a class="kpi" data-kpi="${m.id}" data-truth="${m.truth}" href="${escapeHtml(m.href)}">`}
            <span class="kpi-label">${escapeHtml(m.label)}</span>
            <span class="kpi-value">${escapeHtml(m.value)}</span>
            <span class="kpi-sub">${escapeHtml(m.sub)}</span>
          ${m.tab ? '</button>' : '</a>'}
        `).join('')}
      </div>

      <div class="home-grid">
        <div class="panel home-projects" data-home-projects>
          <div class="panel-head"><h2>Projects</h2><button type="button" class="link-button" data-go-tab="projects">View all →</button></div>
        </div>
        <div class="panel home-focus" id="today-focus" data-home-focus>
          <div class="panel-head"><h2>Today’s focus</h2><span class="count-pill">${focus.length}</span></div>
          ${focus.length === 0
            ? '<p class="muted">No missions in flight. Propose one from the mission board.</p>'
            : `<ul class="focus-list">${focus.map((m) => `
              <li>
                <button type="button" class="focus-item" data-focus-mission="${escapeHtml(m.id)}">
                  <span class="focus-state" data-state="${escapeHtml(m.status)}" aria-hidden="true"></span>
                  <span class="focus-copy"><strong>${escapeHtml(m.title)}</strong><small>${escapeHtml(m.project?.slug ?? 'unknown')} · ${escapeHtml(m.status)}</small></span>
                  ${riskBadge(m.risk_level)}
                </button>
              </li>`).join('')}</ul>`}
        </div>
        <div class="panel home-signals" data-home-signals>
          <div class="panel-head"><h2>Live signals</h2><button type="button" class="link-button" data-go-tab="activity">View all →</button></div>
          ${signals.length === 0
            ? '<p class="muted">No activity recorded yet.</p>'
            : `<ul class="signal-list">${signals.map((ev) => `
              <li class="signal" data-severity="${escapeHtml(ev.severity ?? '')}">
                <span class="signal-dot" aria-hidden="true"></span>
                <span class="signal-copy"><strong>${escapeHtml(ev.event_type)}</strong><small>${escapeHtml(ev.project?.slug ?? 'unknown')} · ${escapeHtml(ev.severity ?? '')}</small></span>
                <time datetime="${escapeHtml(ev.created_at)}">${escapeHtml(relativeTime(ev.created_at))}</time>
              </li>`).join('')}</ul>`}
        </div>
      </div>

      <div class="home-detail" data-home-detail></div>

      <div class="home-tiles">
        ${HOME_TILES.map(([label, sub, kind, target]) => routeMarkup(label, sub, kind, target, 'tile')).join('')}
      </div>
    </section>
  `));

  // The projects module is the real one — same forms, same list, same detail
  // panel — mounted inside the dashboard so the founder's first screen is the
  // working Portfolio, not a picture of one.
  // Bind the Home routes first so a failure inside the projects module can
  // never leave the hero, Chief, KPI and tile buttons dead.
  mount.querySelectorAll('[data-go-tab]').forEach((node) => {
    node.addEventListener('click', () => { state.tab = node.dataset.goTab; render(); });
  });
  mount.querySelectorAll('[data-focus-mission]').forEach((node) => {
    node.addEventListener('click', () => {
      state.tab = 'missions';
      guarded(() => selectMission(node.dataset.focusMission));
    });
  });

  bindFounderChat(mount);

  const projectsMount = mount.querySelector('[data-home-projects]');
  renderProjectsTab(projectsMount);
  const detail = projectsMount.querySelector('#project-detail');
  if (detail) mount.querySelector('[data-home-detail]').appendChild(detail);
}

function renderTabContent() {
  const mount = document.getElementById('tab-content');
  if (!mount) return;
  mount.innerHTML = '';
  if (state.banner) {
    mount.appendChild(el(`<p class="${state.banner.kind === 'error' ? 'error' : 'notice'}">${escapeHtml(state.banner.text)}</p>`));
  }

  if (state.tab === 'home') return renderHomeTab(mount);
  if (state.tab === 'projects') return renderProjectsTab(mount);
  if (state.tab === 'missions') return renderMissionsTab(mount);
  if (state.tab === 'activity') return renderActivityTab(mount);
  if (state.tab === 'l99') return renderL99Tab(mount);
  if (state.tab === 'promptos') return renderPromptOsTab(mount);
  if (state.tab === 'analytics') return renderAnalyticsTab(mount);
  if (state.tab === 'terminal') return renderTerminalTab(mount);
}

async function loadAgents() {
  const data = await api('/agents');
  state.agents = data.agents ?? [];
}

async function loadAuthorityLevels() {
  const data = await api('/authority-levels');
  state.authorityLevels = data.levels ?? [];
}

// ─── Projects tab ────────────────────────────────────────────────────────────

async function loadProjects() {
  await trackedRead('projects', async () => {
    const data = await api('/projects');
    state.projects = data.projects ?? [];
  });
}

function renderProjectsTab(mount) {
  mount.appendChild(el(`
    <div class="panel">
      <h2>Register a project</h2>
      <form id="new-project-form">
        <div class="row">
          <div><label>Slug</label><input name="slug" placeholder="my-project" required /></div>
          <div><label>Name</label><input name="name" placeholder="My Project" required /></div>
          <div><label>Repo (owner/repo)</label><input name="repoIdentifier" placeholder="jussray/my-project" /></div>
        </div>
        <div style="margin-top:0.75rem"><button class="primary" type="submit">Register</button></div>
      </form>
    </div>
    <div class="panel">
      <h2>Projects</h2>
      <div id="project-list"></div>
    </div>
    <div class="panel" id="project-detail" style="display:none"></div>
  `));

  root.querySelector('#new-project-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = withoutBlanks(formValues(e.target));
    guarded(async () => {
      await api('/projects', { method: 'POST', body: JSON.stringify(values) });
      await loadProjects();
      e.target.reset();
    });
  });

  const list = mount.querySelector('#project-list');
  if (state.projects.length === 0) {
    list.innerHTML = '<p class="muted">No projects registered yet.</p>';
  } else {
    list.innerHTML = state.projects.map((p) => `
      <div class="card" data-slug="${escapeHtml(p.slug)}">
        <div class="meta">${escapeHtml(p.repo_provider)} · ${riskBadge(p.risk_level)} · ${escapeHtml(p.status)}</div>
        <div class="title">${escapeHtml(p.name)} <span class="muted mono">(${escapeHtml(p.slug)})</span></div>
        <a class="link-button" href="/control-room/github-workspace.html?project=${encodeURIComponent(p.slug)}" aria-label="Open ${escapeHtml(p.name)} GitHub workspace">Open workspace ↗</a>
      </div>
    `).join('');
    list.querySelectorAll('.card').forEach((card) => {
      card.addEventListener('click', (event) => {
        if (event.target.closest('a')) return;
        selectProject(card.dataset.slug);
      });
    });
  }

  if (state.selectedProjectSlug && state.selectedProject) renderProjectDetail(mount);
}

async function selectProject(slug) {
  await guarded(async () => {
    state.selectedProjectSlug = slug;
    const data = await api(`/projects/${encodeURIComponent(slug)}`);
    state.selectedProject = data;
    state.projectFiles = { ref: data.live?.defaultBranch ?? null, path: '', entries: [] };
    await browseProjectFiles(slug, state.projectFiles.ref, '');
    await loadProjectReleases(slug);
    await loadProjectConnections(slug);
  });
}

async function loadProjectReleases(slug) {
  const data = await api(`/projects/${encodeURIComponent(slug)}/releases`);
  state.projectReleases = data.releases ?? [];
}

async function loadProjectConnections(slug) {
  const data = await api(`/projects/${encodeURIComponent(slug)}/connections`);
  state.projectConnections = data.connections ?? [];
}

async function browseProjectFiles(slug, ref, path) {
  const q = new URLSearchParams();
  if (ref) q.set('ref', ref);
  if (path) q.set('path', path);
  const data = await api(`/projects/${encodeURIComponent(slug)}/files?${q.toString()}`);
  state.projectFiles = { ref: data.ref, path: data.path, entries: data.entries ?? [] };
}

function renderProjectDetail(mount) {
  const panel = mount.querySelector('#project-detail');
  panel.style.display = 'block';
  const p = state.selectedProject;
  const files = state.projectFiles;

  panel.innerHTML = `
    <h2>${escapeHtml(p.project.name)} <span class="muted mono">(${escapeHtml(p.project.slug)})</span></h2>
    <p><a href="/control-room/github-workspace.html?project=${encodeURIComponent(p.project.slug)}">Open this project's GitHub Workspace ↗</a> · <a href="/control-room/?tab=terminal">Guarded terminal</a></p>
    ${p.liveError ? `<p class="error">Live repository fetch failed: ${escapeHtml(p.liveError)}</p>` : ''}
    ${p.live ? `<p class="muted">Default branch: <span class="mono">${escapeHtml(p.live.defaultBranch)}</span></p>` : ''}

    <h3>Files ${files.ref ? `<span class="mono">@ ${escapeHtml(files.ref)}</span>` : ''}${files.path ? ` / ${escapeHtml(files.path)}` : ''}</h3>
    ${files.path ? `<button id="file-up">.. up</button>` : ''}
    <ul class="file-tree" id="project-file-tree">
      ${files.entries.map((entry) => `<li class="${entry.type}" data-path="${escapeHtml(entry.path)}" data-type="${entry.type}">${escapeHtml(entry.path.split('/').pop())}</li>`).join('')}
    </ul>
    <pre id="project-file-content" style="display:none"></pre>

    <h3>New mission</h3>
    <form id="new-mission-form">
      <label>Title</label>
      <input name="title" required placeholder="Fix the checkout race condition" />
      <label>Description</label>
      <textarea name="description" rows="2"></textarea>
      <div class="row">
        <div><label>Builder agent</label><input name="builderAgent" list="agent-options-new-mission" placeholder="claude-code" /></div>
        <div><label>Reviewer agent</label><input name="reviewerAgent" list="agent-options-new-mission" placeholder="codex" /></div>
      </div>
      ${agentDatalist('agent-options-new-mission')}
      <label>Required checks (comma-separated) — leave blank and this mission can never leave "sandboxed" automatically</label>
      <input name="requiredChecks" placeholder="unit_test, typecheck" />
      <div style="margin-top:0.5rem"><button class="primary" type="submit">Create mission</button></div>
    </form>

    <h3>Release Center <span class="muted">(read-only — deploy/rollback execution isn't wired up yet)</span></h3>
    ${state.projectReleases.length === 0 ? '<p class="muted">No releases recorded.</p>' : state.projectReleases.map((r) => `
      <div class="card" style="cursor:default">
        <div class="meta">${escapeHtml(r.version ?? 'unversioned')} · <span class="mono">${escapeHtml((r.commit_sha ?? '').slice(0, 12))}</span></div>
        <div class="title">
          <span class="badge ${r.status === 'deployed' ? 'ok' : r.status === 'failed' ? 'danger' : ''}">${escapeHtml(r.status)}</span>
          ${r.deployed_at ? ` · deployed ${escapeHtml(new Date(r.deployed_at).toLocaleString())}` : ''}
        </div>
      </div>
    `).join('')}

    <h3>MCP / Connector Hub</h3>
    ${state.projectConnections.length === 0 ? '<p class="muted">No connections registered.</p>' : state.projectConnections.map((c) => `
      <div class="card" style="cursor:default" data-connection-id="${escapeHtml(c.id)}">
        <div class="meta">
          <span class="badge ${c.status === 'active' ? 'ok' : c.status === 'error' ? 'danger' : 'warn'}">${escapeHtml(c.status)}</span>
          ${c.authority_level ? ` · <span class="badge">${escapeHtml(c.authority_level)}</span>` : ' · <span class="muted">no authority level set</span>'}
          ${c.last_checked_at ? ` · last checked ${escapeHtml(new Date(c.last_checked_at).toLocaleString())}` : ' · never checked'}
        </div>
        <div class="title">${escapeHtml(c.connection_type)}${c.label ? ` — ${escapeHtml(c.label)}` : ''}</div>
        ${(c.capabilities ?? []).length > 0 ? `<p class="muted">${(c.capabilities ?? []).map(escapeHtml).join(', ')}</p>` : ''}
        ${c.data_boundary ? `<p class="muted">Boundary: ${escapeHtml(c.data_boundary)}</p>` : ''}
        ${c.secret_ref ? `<p class="muted">Secret ref: <span class="mono">${escapeHtml(c.secret_ref)}</span></p>` : ''}
        <button class="connection-check-btn" data-connection-id="${escapeHtml(c.id)}" type="button">Check now</button>
      </div>
    `).join('')}
    <form id="new-connection-form">
      <div class="row">
        <div><label>Type</label>
          <select name="connectionType">
            <option>github</option><option>git</option><option>cloudflare</option><option>supabase</option>
            <option>openai</option><option>anthropic</option><option>perplexity</option>
            <option>figma</option><option>canva</option><option>playwright</option>
            <option>gmail</option><option>calendar</option><option>context7</option>
            <option>shopify</option><option>expo</option><option>apple</option><option>google_play</option>
            <option>stripe</option><option>other</option>
          </select>
        </div>
        <div><label>Label</label><input name="label" placeholder="production" /></div>
        <div><label>Authority level</label>
          <select name="authorityLevel">
            <option value="">unset</option>
            ${state.authorityLevels.map((a) => `<option value="${a.level}">${a.level} — ${escapeHtml(a.label)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="row">
        <div><label>Secret ref (pointer only — never a real secret)</label><input name="secretRef" placeholder="CLOUDFLARE_API_TOKEN" /></div>
        <div><label>Capabilities (comma-separated)</label><input name="capabilities" placeholder="inspect_repos, create_branch" /></div>
      </div>
      <label>Data boundary</label>
      <input name="dataBoundary" placeholder="Sanitized operational events only, no teen journal content." />
      <div style="margin-top:0.5rem"><button type="submit">Register connection</button></div>
    </form>
  `;

  panel.querySelectorAll('.connection-check-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      guarded(async () => {
        const data = await api(`/projects/${encodeURIComponent(p.project.slug)}/connections/${btn.dataset.connectionId}/check`, {
          method: 'POST',
          body: JSON.stringify({ status: 'active' }),
        });
        const updatedConnection = data?.connection;
        if (!updatedConnection || updatedConnection.id !== btn.dataset.connectionId || !updatedConnection.last_checked_at) {
          throw new Error('Connection check did not return the updated connection receipt.');
        }
        const loadedIndex = state.projectConnections.findIndex((connection) => connection.id === updatedConnection.id);
        if (loadedIndex < 0) {
          throw new Error('Connection check receipt does not match the loaded project connection.');
        }
        state.projectConnections = state.projectConnections.map((connection) => (
          connection.id === updatedConnection.id ? updatedConnection : connection
        ));
        setBanner('notice', 'Connection check recorded.');
      });
    });
  });

  panel.querySelector('#file-up')?.addEventListener('click', () => {
    const parent = files.path.split('/').slice(0, -1).join('/');
    guarded(() => browseProjectFiles(p.project.slug, files.ref, parent));
  });

  panel.querySelectorAll('#project-file-tree li').forEach((node) => {
    node.addEventListener('click', () => {
      const { path, type } = node.dataset;
      if (type === 'dir') {
        guarded(() => browseProjectFiles(p.project.slug, files.ref, path));
      } else {
        guarded(async () => {
          const q = new URLSearchParams({ path, ...(files.ref ? { ref: files.ref } : {}) });
          const data = await api(`/projects/${encodeURIComponent(p.project.slug)}/file?${q.toString()}`);
          const pre = panel.querySelector('#project-file-content');
          pre.style.display = 'block';
          pre.textContent = data.content;
        });
      }
    });
  });

  panel.querySelector('#new-mission-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = withoutBlanks(formValues(e.target));
    if (values.requiredChecks) values.requiredChecks = values.requiredChecks.split(',').map((c) => c.trim()).filter(Boolean);
    guarded(async () => {
      await api(`/projects/${encodeURIComponent(p.project.slug)}/missions`, {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setBanner('notice', 'Mission created. See the Missions tab.');
      e.target.reset();
    });
  });

  panel.querySelector('#new-connection-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = withoutBlanks(formValues(e.target));
    if (values.capabilities) values.capabilities = values.capabilities.split(',').map((c) => c.trim()).filter(Boolean);
    guarded(async () => {
      await api(`/projects/${encodeURIComponent(p.project.slug)}/connections`, {
        method: 'POST',
        body: JSON.stringify(values),
      });
      await loadProjectConnections(p.project.slug);
      e.target.reset();
    });
  });
}

// ─── Missions tab ────────────────────────────────────────────────────────────

const MISSION_LANES = ['proposed', 'sandboxed', 'in_review', 'approved', 'integrated', 'deployed', 'rejected', 'rolled_back'];

async function loadMissions() {
  await trackedRead('missions', async () => {
    const data = await api('/dashboard/tasks');
    state.missions = data.tasks ?? [];
  });
}

function renderMissionsTab(mount) {
  mount.appendChild(el(`
    <div class="panel">
      <div class="toolbar"><button id="refresh-missions">Refresh</button></div>
      <div class="grid-lanes" id="mission-lanes"></div>
    </div>
    <div class="panel" id="mission-detail" style="display:none"></div>
  `));

  mount.querySelector('#refresh-missions').addEventListener('click', () => guarded(loadMissions));

  const lanes = mount.querySelector('#mission-lanes');
  lanes.innerHTML = MISSION_LANES.map((lane) => {
    const items = state.missions.filter((m) => m.status === lane);
    return `
      <div class="lane">
        <h4>${lane} (${items.length})</h4>
        ${items.map((m) => `
          <div class="card" data-id="${escapeHtml(m.id)}">
            <div class="meta">${escapeHtml(m.project?.slug ?? 'unknown')} · ${riskBadge(m.risk_level)}</div>
            <div class="title">${escapeHtml(m.title)}</div>
          </div>
        `).join('')}
      </div>
    `;
  }).join('');

  lanes.querySelectorAll('.card').forEach((card) => {
    card.addEventListener('click', () => guarded(() => selectMission(card.dataset.id)));
  });

  if (state.selectedMissionId) renderMissionDetail(mount);
}

async function selectMission(id) {
  if (id !== state.selectedMissionId) proofGateSelectionGeneration += 1;
  state.selectedMissionId = id;
  state.missionFiles = { path: '', content: '', dirty: false };
  const [council, runs, costs, fastlaneReadiness] = await Promise.all([
    api(`/missions/${encodeURIComponent(id)}/council`),
    api(`/missions/${encodeURIComponent(id)}/runs`),
    api(`/missions/${encodeURIComponent(id)}/costs`),
    api(`/missions/${encodeURIComponent(id)}/council/fastlane/readiness`),
  ]);
  state.missionCouncil = council.conversations ?? [];
  state.missionRuns = runs.runs ?? [];
  state.missionCosts = costs;
  state.missionFastlaneReadiness = fastlaneReadiness ?? null;
}

function renderMissionDetail(mount) {
  const panel = mount.querySelector('#mission-detail');
  const mission = state.missions.find((m) => m.id === state.selectedMissionId);
  if (!mission) {
    panel.style.display = 'none';
    delete panel.dataset.missionId;
    return;
  }
  panel.style.display = 'block';
  panel.dataset.missionId = mission.id;

  const editable = mission.status === 'sandboxed' || mission.status === 'in_review';
  // create_branch is proof-gated too (PROOF_GATED_ACTIONS in approvals.ts)
  // and that gate must run BEFORE the branch exists, i.e. while still
  // 'proposed' — so this form can't be nested inside `editable` only, or
  // there would be no way to ever pass the create_branch gate at all.
  const canRunProofGate = mission.status === 'proposed' || editable;
  const fastlaneReadiness = state.missionFastlaneReadiness;
  const fastlanePeers = Array.isArray(fastlaneReadiness?.availablePeers) ? fastlaneReadiness.availablePeers : [];
  const fastlaneReady = fastlaneReadiness?.state === 'ready' && fastlanePeers.length >= 2;
  const fastlanePeerLabels = { gemini: 'Gemini', codex: 'Codex', 'claude-code': 'Claude Code', perplexity: 'Perplexity', deepseek: 'DeepSeek', muse: 'Muse' };
  const preferredFastlanePeers = ['codex', 'claude-code'];
  const defaultFastlanePeers = [...preferredFastlanePeers.filter((peer) => fastlanePeers.includes(peer)), ...fastlanePeers.filter((peer) => !preferredFastlanePeers.includes(peer))].slice(0, 2);
  const fastlaneSection = fastlaneReady ? `
    <h3>Fastlane Council · advisory</h3>
    <p class="muted" data-fastlane-boundary>Explicit opt-in parallel review. This does not execute tasks, merge, deploy, spend, or publish. Stage 3 task proposals remain PENDING until a founder accepts them.</p>
    <form id="fastlane-form">
      <label>Review goal</label>
      <textarea name="goal" rows="3" maxlength="3000" required>${escapeHtml(mission.title)}</textarea>
      <label>Context seed</label>
      <textarea name="seed" rows="4" maxlength="12000">${escapeHtml(mission.description ?? mission.title)}</textarea>
      <fieldset>
        <legend>Configured peer seats (choose 2–4)</legend>
        <div class="row">
          ${fastlanePeers.map((peer) => `<label><input type="checkbox" name="participants" value="${escapeHtml(peer)}" ${defaultFastlanePeers.includes(peer) ? 'checked' : ''}> ${escapeHtml(fastlanePeerLabels[peer] ?? peer)}</label>`).join('')}
        </div>
      </fieldset>
      <div style="margin-top:0.5rem"><button class="primary" type="submit">Run Fastlane review</button></div>
    </form>
    <p class="muted">Fastlane produces review receipts only. No automatic acceptance or execution is available from this panel.</p>
  ` : `
    <h3>Fastlane Council · advisory</h3>
    <p class="muted" data-fastlane-boundary>Fastlane is not ready: ${fastlanePeers.length} of 2 required provider adapters are configured. Available: ${fastlanePeers.map((peer) => escapeHtml(fastlanePeerLabels[peer] ?? peer)).join(', ') || 'none'}. No model calls were made. Add a second approved provider adapter and model binding before starting Fastlane.</p>
  `;

  panel.innerHTML = `
    <h2>${escapeHtml(mission.title)}</h2>
    <p class="muted">${escapeHtml(mission.project?.slug ?? '')} · <span class="badge">${escapeHtml(mission.status)}</span> · branch: <span class="mono">${escapeHtml(mission.branch_ref ?? '—')}</span></p>
    ${mission.description ? `<p>${escapeHtml(mission.description)}</p>` : ''}

    <h3>Multitool assignment</h3>
    <p class="muted">Builder: <strong>${escapeHtml(mission.builder_agent ?? 'unassigned')}</strong> · Reviewer: <strong>${escapeHtml(mission.reviewer_agent ?? 'unassigned')}</strong></p>
    <form id="assign-agents-form">
      <div class="row">
        <div><label>Builder agent</label><input name="builderAgent" list="agent-options-assign" value="${escapeHtml(mission.builder_agent ?? '')}" /></div>
        <div><label>Reviewer agent</label><input name="reviewerAgent" list="agent-options-assign" value="${escapeHtml(mission.reviewer_agent ?? '')}" /></div>
      </div>
      ${agentDatalist('agent-options-assign')}
      <div style="margin-top:0.5rem"><button type="submit">Save assignment</button></div>
    </form>

    ${mission.status === 'proposed' ? `
      <h3>Create sandbox branch</h3>
      <form id="create-branch-form">
        <div class="row">
          <div><label>Base ref</label><input name="baseRef" value="main" /></div>
          <div><label>Branch name</label><input name="branchName" placeholder="mission/${mission.id.slice(0, 8)}" /></div>
        </div>
        <div style="margin-top:0.5rem"><button class="primary" type="submit">Create branch</button></div>
      </form>
    ` : ''}

    ${canRunProofGate ? `
      <h3>Run proof gate</h3>
      <form id="proof-gate-form">
        <label>Gate ID</label>
        <select name="gateId">
          <option value="create_branch">create_branch</option>
          <option value="merge">merge</option>
        </select>
        <label>Files changed (comma-separated) — required, the gate rejects an empty list</label>
        <input name="filesChanged" placeholder="src/index.ts" required />
        <label>Checks run (comma-separated) — required, the gate rejects an empty list</label>
        <input name="checksRun" placeholder="typecheck, unit_test" required />
        <label>Behavior changed</label><input name="behaviorChanged" required />
        <label>Security impact</label><input name="securityImpact" value="none" required />
        <label>Deployment impact</label><input name="deploymentImpact" value="none" required />
        <label>Rollback path</label><input name="rollbackPath" required />
        <div style="margin-top:0.5rem"><button class="primary" type="submit">Run proof gate</button></div>
      </form>
    ` : ''}

    ${editable ? `
      <h3>Edit files on ${escapeHtml(mission.branch_ref)}</h3>
      <div class="row">
        <div><label>Path</label><input id="mission-file-path" value="${escapeHtml(state.missionFiles.path)}" placeholder="src/example.ts" /></div>
      </div>
      <div class="toolbar">
        <button id="mission-file-load">Load</button>
      </div>
      <textarea class="code" id="mission-file-editor">${escapeHtml(state.missionFiles.content)}</textarea>
      <label>Commit message</label>
      <input id="mission-commit-message" placeholder="Describe the change" />
      <div style="margin-top:0.5rem"><button class="primary" id="mission-commit-btn">Commit to ${escapeHtml(mission.branch_ref ?? '')}</button></div>
    ` : ''}

    ${mission.status === 'approved' ? `
      <h3>Execute merge</h3>
      <form id="execute-merge-form">
        <div class="row">
          <div><label>Expected head SHA (40 hex)</label><input name="expectedHeadSha" class="mono" required /></div>
          <div><label>Idempotency key</label><input name="idempotencyKey" value="${escapeHtml(mission.id)}-merge-${Date.now()}" required /></div>
        </div>
        <div style="margin-top:0.5rem"><button class="primary" type="submit">Execute merge</button></div>
      </form>
    ` : ''}

    <h3>Agent Council</h3>
    ${state.missionCouncil.length === 0 ? '<p class="muted">No council rounds recorded for this mission.</p>' : state.missionCouncil.map((c) => `
      <div class="card" style="cursor:default">
        <div class="meta">Round ${escapeHtml(c.round)} · ${(c.participants ?? []).map(escapeHtml).join(', ')}</div>
        <div class="title">${escapeHtml(c.outcome ?? 'in progress')}</div>
      </div>
    `).join('')}
    <form id="log-council-form">
      <label>Participants (comma-separated)</label>
      <input name="participants" list="agent-options-council" placeholder="claude-code, codex, redteam" required />
      ${agentDatalist('agent-options-council')}
      <label>Outcome</label><input name="outcome" placeholder="approved" />
      <div style="margin-top:0.5rem"><button type="submit">Log council round</button></div>
    </form>

     ${fastlaneSection}

    <h3>Bench — runner/CI checks <span class="muted">(read-only, produced by the guarded terminal + proof gate)</span></h3>
    ${state.missionRuns.length === 0 ? '<p class="muted">No runner checks recorded for this mission.</p>' : state.missionRuns.map((r) => `
      <div class="card" style="cursor:default">
        <div class="meta">${escapeHtml(r.runner_profile ?? 'default')} · ${r.started_at ? escapeHtml(new Date(r.started_at).toLocaleString()) : ''}</div>
        <div class="title"><span class="badge ${r.status === 'passed' ? 'ok' : r.status === 'failed' ? 'danger' : ''}">${escapeHtml(r.status)}</span></div>
      </div>
    `).join('')}

    <h3>Mission cost ledger</h3>
    ${state.missionCosts && state.missionCosts.costs.length > 0
      ? `<p class="muted">Total: $${state.missionCosts.totalUsd.toFixed(4)}</p>`
      : '<p class="muted">No agent cost records for this mission.</p>'}
    <form id="log-cost-form">
      <div class="row">
        <div><label>Agent</label><input name="agentName" list="agent-options-cost" required /></div>
        <div><label>Provider</label><input name="provider" placeholder="anthropic" /></div>
        <div><label>Cost (USD)</label><input name="costUsd" type="number" step="0.0001" min="0" /></div>
      </div>
      ${agentDatalist('agent-options-cost')}
      <div style="margin-top:0.5rem"><button type="submit">Log cost</button></div>
    </form>
  `;

  panel.querySelector('#create-branch-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    // Blank fields must be OMITTED, not sent as ''. The backend falls back
    // to 'main' / `mission/${id}` with `?? default`, which only triggers on
    // undefined — an empty string would silently create a branch/ref with
    // an empty name instead of the intended default.
    const values = withoutBlanks(formValues(e.target));
    guarded(async () => {
      await api(`/approvals/${mission.id}/execute`, {
        method: 'POST',
        body: JSON.stringify({
          actionType: 'create_branch',
          idempotencyKey: `${mission.id}-branch-${Date.now()}`,
          payload: values,
        }),
      });
      await loadMissions();
      setBanner('notice', 'Branch created.');
    });
  });

  panel.querySelector('#assign-agents-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = withoutBlanks(formValues(e.target));
    guarded(async () => {
      await api(`/missions/${mission.id}`, { method: 'PATCH', body: JSON.stringify(values) });
      await loadMissions();
      setBanner('notice', 'Agent assignment saved.');
    });
  });

  panel.querySelector('#fastlane-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const values = formValues(e.target);
    const participants = [...e.target.querySelectorAll('input[name="participants"]:checked')].map((input) => input.value);
    const goal = typeof values.goal === 'string' ? values.goal.trim() : '';
    const seed = typeof values.seed === 'string' ? values.seed.trim() : '';
    if (participants.length < 2 || participants.length > 4) {
      setBanner('error', 'Choose 2 to 4 Council peers for Fastlane.');
      render();
      return;
    }
    if (!goal) {
      setBanner('error', 'A Fastlane review goal is required.');
      render();
      return;
    }
    guarded(async () => {
      const result = await api('/missions/' + encodeURIComponent(mission.id) + '/council/fastlane', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'fastlane', goal, seed: seed || goal, participants, sensitivity: 'internal',
          sourceRef: 'control-room:mission-fastlane:' + mission.id,
        }),
      });
      await selectMission(mission.id);
      setBanner('notice', 'Fastlane advisory review saved (' + result.executionState + '). Task proposals remain PENDING; no task was executed or authorized.');
    });
  });
  panel.querySelector('#log-council-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = formValues(e.target);
    const participants = values.participants.split(',').map((p) => p.trim()).filter(Boolean);
    guarded(async () => {
      await api(`/missions/${mission.id}/council`, {
        method: 'POST',
        body: JSON.stringify({ participants, outcome: values.outcome || undefined }),
      });
      state.missionCouncil = (await api(`/missions/${mission.id}/council`)).conversations ?? [];
      e.target.reset();
    });
  });

  panel.querySelector('#log-cost-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = withoutBlanks(formValues(e.target));
    if (values.costUsd) values.costUsd = Number(values.costUsd);
    guarded(async () => {
      await api(`/missions/${mission.id}/costs`, { method: 'POST', body: JSON.stringify(values) });
      state.missionCosts = await api(`/missions/${mission.id}/costs`);
      e.target.reset();
    });
  });

  panel.querySelector('#mission-file-load')?.addEventListener('click', () => {
    const path = panel.querySelector('#mission-file-path').value.trim();
    guarded(async () => {
      const q = new URLSearchParams({ path, ref: mission.branch_ref });
      const data = await api(`/projects/${encodeURIComponent(mission.project.slug)}/file?${q.toString()}`);
      state.missionFiles = { path, content: data.content, dirty: false };
    });
  });

  panel.querySelector('#mission-commit-btn')?.addEventListener('click', () => {
    const path = panel.querySelector('#mission-file-path').value.trim();
    const content = panel.querySelector('#mission-file-editor').value;
    const message = panel.querySelector('#mission-commit-message').value.trim() || `Edit ${path}`;
    if (!path) { setBanner('error', 'Path is required.'); render(); return; }
    // One idempotency key per exact payload, tracked per mission. Double-clicks
    // and retries after a network error resend the same payload, so they reuse
    // the same key and the server replays instead of committing twice.
    // A changed payload mints a new key.
    const payload = JSON.stringify({ path, message, content });
    const intent = patchIntentFor(mission.id, payload);
    guarded(async () => {
      try {
        await api(`/approvals/${mission.id}/patch`, {
          method: 'POST',
          body: JSON.stringify({ message, idempotencyKey: intent.key, changes: [{ path, content }] }),
        });
      } catch (err) {
        if (POISONED_KEY_CODES.has(err.code)) patchCommitIntents.delete(mission.id);
        throw err;
      }
      patchCommitIntents.delete(mission.id);
      setBanner('notice', `Committed ${path} to ${mission.branch_ref}.`);
    });
  });

  const proofGateForm = panel.querySelector('#proof-gate-form');
  if (proofGateForm) proofGateScopes.set(proofGateForm, proofGateScope(mission));
  proofGateForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const submittedScope = proofGateScopes.get(e.target);
    // Mission selection changes before its asynchronous detail read finishes.
    // A previously visible form must never submit proof for that stale view.
    if (activeProofGateForm(submittedScope) !== e.target) {
      setBanner('error', 'Proof gate view changed. Review the selected mission before submitting.');
      render();
      return;
    }
    const values = proofGateValues(e.target);
    const splitList = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
    guarded(async () => {
      const result = await api(`/approvals/${mission.id}/run-proof-gate`, {
        method: 'POST',
        body: JSON.stringify({
          gateId: values.gateId,
          evidence: {
            filesChanged: splitList(values.filesChanged),
            checksRun: splitList(values.checksRun),
            failures: [],
            unresolvedRisks: [],
            behaviorChanged: values.behaviorChanged,
            securityImpact: values.securityImpact,
            deploymentImpact: values.deploymentImpact,
            rollbackPath: values.rollbackPath,
          },
        }),
      });
      if (result?.ok === true && result.gateStatus === 'converged') clearSubmittedProofGateDraft(submittedScope, values);
      await loadMissions();
      setBanner('notice', 'Proof gate evaluated.');
    });
  });

  panel.querySelector('#execute-merge-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const values = formValues(e.target);
    guarded(async () => {
      await api(`/approvals/${mission.id}/execute`, {
        method: 'POST',
        body: JSON.stringify({
          actionType: 'merge',
          idempotencyKey: values.idempotencyKey,
          payload: { expectedHeadSha: values.expectedHeadSha },
        }),
      });
      await loadMissions();
      setBanner('notice', 'Merge executed.');
    });
  });
}

// ─── Activity tab ────────────────────────────────────────────────────────────

async function loadActivity() {
  await trackedRead('activity', async () => {
    const data = await api('/dashboard/activity');
    state.activity = data.activity ?? [];
  });
}

function renderActivityTab(mount) {
  mount.appendChild(el(`
    <div class="panel">
      <div class="toolbar"><button id="refresh-activity">Refresh</button></div>
      <div id="activity-list"></div>
    </div>
  `));
  mount.querySelector('#refresh-activity').addEventListener('click', () => guarded(loadActivity));

  const list = mount.querySelector('#activity-list');
  list.innerHTML = state.activity.length === 0
    ? '<p class="muted">No activity yet.</p>'
    : state.activity.map((ev) => `
      <div class="card">
        <div class="meta">${escapeHtml(new Date(ev.created_at).toLocaleString())} · ${escapeHtml(ev.project?.slug ?? 'unknown')} · ${escapeHtml(ev.severity)}</div>
        <div class="title">${escapeHtml(ev.event_type)}</div>
      </div>
    `).join('');
}

// ─── L99 tab ─────────────────────────────────────────────────────────────────

async function loadL99() {
  try {
    const data = await api('/l99/status');
    state.l99 = data;
  } catch (err) {
    state.l99 = { error: err instanceof Error ? err.message : String(err) };
  }
}

function renderL99Tab(mount) {
  mount.appendChild(el(`
    <div class="panel">
      <div class="toolbar">
        <button id="refresh-l99">Refresh</button>
        <button id="seed-l99">Seed L99 project</button>
      </div>
      <div id="l99-body"></div>
    </div>
  `));

  mount.querySelector('#refresh-l99').addEventListener('click', () => guarded(loadL99));
  mount.querySelector('#seed-l99').addEventListener('click', () => guarded(async () => {
    await api('/l99/seed', { method: 'POST' });
    await loadL99();
  }));

  const body = mount.querySelector('#l99-body');
  if (!state.l99) { body.innerHTML = '<p class="muted">Loading…</p>'; return; }
  if (state.l99.error) { body.innerHTML = `<p class="error">${escapeHtml(state.l99.error)}</p>`; return; }

  body.innerHTML = `
    <p><strong>${state.l99.standaloneLaunchReady ? '✅ Standalone launch ready' : '🚧 Not ready yet'}</strong></p>
    <p class="muted">${escapeHtml(state.l99.redTeamVerdict)}</p>
    ${state.l99.oodaFiringOrder.map((gate) => `
      <div class="card">
        <div class="meta">Gate ${gate.order}${gate.requiresApproval ? ' · requires founder approval' : ''}</div>
        <div class="title">${escapeHtml(gate.label)} — <span class="badge ${gate.status === 'pass' ? 'ok' : gate.status === 'not_run' ? '' : 'danger'}">${escapeHtml(gate.status)}</span></div>
      </div>
    `).join('')}
  `;
}

// ─── PromptOS tab ────────────────────────────────────────────────────────────

async function loadPromptTemplates() {
  const data = await api('/promptos');
  state.promptTemplates = data.templates ?? [];
}

async function selectTemplate(id) {
  state.selectedTemplateId = id;
  state.selectedTemplate = await api(`/promptos/${encodeURIComponent(id)}`);
}

function renderPromptOsTab(mount) {
  mount.appendChild(el(`
    <div class="panel">
      <h2>New template</h2>
      <form id="new-template-form">
        <div class="row">
          <div><label>Name</label><input name="name" required /></div>
          <div><label>Slash command</label><input name="slashCommand" placeholder="/redteam" /></div>
          <div><label>Category</label><input name="category" placeholder="modes" /></div>
        </div>
        <label>Tagline</label><input name="tagline" />
        <label>Body template — use [PLACEHOLDER] for variables</label>
        <textarea class="code" name="bodyTemplate" required rows="6"></textarea>
        <div style="margin-top:0.5rem"><button class="primary" type="submit">Create template</button></div>
      </form>
    </div>
    <div class="panel">
      <h2>Templates</h2>
      <div id="template-list"></div>
    </div>
    <div class="panel" id="template-detail" style="display:none"></div>
    <div class="panel" id="promptos-command-intake-panel">
      <h2>Chief command intake</h2>
      <p class="muted">Import a PromptOS <code>promptos/public-command-intent@v1</code> request. FCR authenticates this founder session and forwards the bounded proposal to Chief through the private service binding. Authority remains unresolved; this route never executes the request. Send only a minimized project goal: never include API keys, access tokens, private prompts, or restricted personal records.</p>
      <form id="promptos-command-intake-form">
        <label>PromptOS command request JSON</label>
        <textarea class="code" id="promptos-command-intent-json" name="intentJson" rows="8" required placeholder='{"intent":{"schema":"promptos/public-command-intent@v1",...}}'></textarea>
        <div style="margin-top:0.5rem"><button class="primary" type="submit" data-promptos-command-submit>Send proposal to Chief</button></div>
      </form>
      <div id="promptos-command-intake-result" aria-live="polite" style="margin-top:0.75rem">
        ${state.promptosCommandIntake ? `<p class="notice">Chief proposal received. Authority is unresolved and execution is not authorized.</p><pre class="code">${escapeHtml(JSON.stringify(state.promptosCommandIntake, null, 2))}</pre>` : '<p class="muted">No Chief/FCR command intake received in this session.</p>'}
      </div>
      <div class="toolbar"><button type="button" id="copy-promptos-command-intake" ${state.promptosCommandIntake ? '' : 'disabled'}>Copy response for PromptOS V6</button></div>
    </div>
  `));

  mount.querySelector('#promptos-command-intake-form').addEventListener('submit', (e) => {
    e.preventDefault();
    guarded(async () => {
      state.promptosCommandIntake = null;
      const parsed = JSON.parse(mount.querySelector('#promptos-command-intent-json').value);
      const intent = parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.intent
        ? parsed.intent
        : parsed;
      if (!intent || typeof intent !== 'object' || Array.isArray(intent)
        || intent.schema !== 'promptos/public-command-intent@v1') {
        throw new Error('Paste a PromptOS public-command-intent@v1 object.');
      }
      const response = await api('/promptos/command-intake', {
        method: 'POST',
        body: JSON.stringify({ intent }),
      });
      const intake = response?.intake;
      if (response?.proposalOnly !== true
        || response?.acceptedForAuthorityResolution !== false
        || response?.executionAuthorized !== false
        || response?.nextRequiredContract !== 'juss-v10/capability-plan@v1'
        || intake?.contract !== 'juss/fcr-public-command-intake@v1'
        || intake?.receivedFrom !== 'chief-ai-machine'
        || intake?.acceptedForCapabilityPlanning !== true
        || intake?.acceptedForAuthorityResolution !== false
        || intake?.authorityState !== 'unresolved'
        || intake?.actionAuthority !== false
        || intake?.executionAuthorized !== false
        || intake?.nextRequiredContract !== 'juss-v10/capability-plan@v1'
        || typeof intake?.project !== 'string'
        || !/^[a-z0-9][a-z0-9._-]{0,127}$/i.test(intake?.project ?? '')
        || typeof intake?.commandId !== 'string'
        || typeof intake?.capabilityId !== 'string'
        || typeof intake?.requestedOutcome !== 'string'
        || !intake.requestedOutcome.trim()
        || intake?.specialistProduct !== intake?.project
        || !/^[a-f0-9]{64}$/i.test(intake?.sourceIntentFingerprint ?? '')
        || !/^[a-f0-9]{64}$/i.test(intake?.chiefHandoffFingerprint ?? '')
        || !/^[a-f0-9]{40}$/i.test(intake?.chiefReleaseSha ?? '')) {
        throw new Error('FCR/Chief response did not preserve the proposal-only authority boundary.');
      }
      state.promptosCommandIntake = response;
      setBanner('notice', 'Chief accepted the proposal for capability planning. FCR authority remains unresolved; no action was executed.');
    });
  });

  mount.querySelector('#copy-promptos-command-intake').addEventListener('click', () => {
    guarded(async () => {
      if (!state.promptosCommandIntake?.intake) throw new Error('No Chief/FCR intake is available to copy.');
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable in this browser.');
      await navigator.clipboard.writeText(JSON.stringify(state.promptosCommandIntake, null, 2));
      setBanner('notice', 'FCR/Chief proposal copied. Paste the response into PromptOS V6 to compile it.');
    });
  });

  mount.querySelector('#new-template-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = formValues(e.target);
    guarded(async () => {
      await api('/promptos', { method: 'POST', body: JSON.stringify(values) });
      await loadPromptTemplates();
      e.target.reset();
    });
  });

  const list = mount.querySelector('#template-list');
  list.innerHTML = state.promptTemplates.length === 0
    ? '<p class="muted">No templates yet.</p>'
    : state.promptTemplates.map((t) => `
      <div class="card" data-id="${escapeHtml(t.id)}">
        <div class="meta">${t.slash_command ? escapeHtml(t.slash_command) + ' · ' : ''}${escapeHtml(t.category ?? 'uncategorized')}${t.is_starred ? ' · ★' : ''}</div>
        <div class="title">${escapeHtml(t.name)} <span class="muted">v${escapeHtml(t.current_version)}</span></div>
      </div>
    `).join('');

  list.querySelectorAll('.card').forEach((card) => {
    card.addEventListener('click', () => guarded(() => selectTemplate(card.dataset.id)));
  });

  if (state.selectedTemplateId) renderTemplateDetail(mount);
}

function renderTemplateDetail(mount) {
  const panel = mount.querySelector('#template-detail');
  const t = state.selectedTemplate;
  if (!t) { panel.style.display = 'none'; return; }
  panel.style.display = 'block';

  panel.innerHTML = `
    <h2>${escapeHtml(t.template.name)}</h2>
    <p class="muted">${escapeHtml(t.template.tagline ?? '')}</p>
    <pre>${escapeHtml(t.template.body_template)}</pre>
    <form id="edit-template-form">
      <label>New body (creates version ${t.template.current_version + 1})</label>
      <textarea class="code" name="bodyTemplate" rows="6">${escapeHtml(t.template.body_template)}</textarea>
      <label>Change note</label><input name="changeNote" />
      <div style="margin-top:0.5rem"><button class="primary" type="submit">Save new version</button></div>
    </form>
    <h3>Version history</h3>
    ${t.versions.map((v) => `<div class="card" style="cursor:default"><div class="meta">v${escapeHtml(v.version)} · ${escapeHtml(new Date(v.created_at).toLocaleString())}</div><div class="title">${escapeHtml(v.change_note ?? '—')}</div></div>`).join('')}
  `;

  panel.querySelector('#edit-template-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = formValues(e.target);
    guarded(async () => {
      await api(`/promptos/${encodeURIComponent(t.template.id)}`, { method: 'PATCH', body: JSON.stringify(values) });
      await selectTemplate(t.template.id);
      await loadPromptTemplates();
    });
  });
}

// ─── Analytics tab ───────────────────────────────────────────────────────────

async function loadCosts() {
  await trackedRead('costs', async () => {
    const [costs, observations] = await Promise.allSettled([
      api('/dashboard/costs'), api('/dashboard/jusspay-observations')
    ]);
    state.jusspayObservations = observations.status === 'fulfilled' ? observations.value : { state: 'unavailable' };
    if (costs.status === 'rejected') throw costs.reason;
    state.costs = costs.value;
  });
}

function renderAnalyticsTab(mount) {
  mount.appendChild(el(`
    <div class="panel">
      <div class="toolbar"><button id="refresh-costs">Refresh</button></div>
      <div id="analytics-body"></div>
      <section id="jusspay-observations" aria-label="JussPay commerce observations"></section>
    </div>
  `));

  mount.querySelector('#refresh-costs').addEventListener('click', () => guarded(loadCosts));

  const obs = state.jusspayObservations;
  const observationPanel = mount.querySelector('#jusspay-observations');
  const money = (minor) => Number.isSafeInteger(minor) && minor >= 0 ? new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'}).format(minor / 100) : 'Not observed';
  const observed = obs?.state === 'observed';
  const coverage = observed ? (obs.partial ? 'Partial: latest ' + obs.receiptCount + ' of ' + obs.availableReceiptCount + ' received receipts' : obs.receiptCount + ' received receipts') : (obs?.state === 'no_observations' ? 'No payment observations received' : 'Receipt ledger unavailable');
  observationPanel.innerHTML = '<h2>JussPay commerce observations</h2><p class="muted">' + escapeHtml(coverage) + '</p>' +
    '<p>Observed gross: <strong>' + escapeHtml(observed ? money(obs.observedGrossMinor) : 'Not observed') + '</strong></p>' +
    (observed ? '<p>Paid orders: ' + escapeHtml(obs.paymentOrders) + ' · Refund holds: ' + escapeHtml(obs.refundHoldOrders) + ' · Dispute holds: ' + escapeHtml(obs.disputeHoldOrders) + '</p>' +
      (Array.isArray(obs.byProduct) ? obs.byProduct.map(p => '<div class="card" style="cursor:default"><div class="title">' + escapeHtml(p.product) + ' — ' + escapeHtml(money(p.observedGrossMinor)) + '</div><div class="meta">' + escapeHtml(p.paymentOrders) + ' paid · ' + escapeHtml(p.refundHoldOrders) + ' refund holds · ' + escapeHtml(p.disputeHoldOrders) + ' dispute holds</div></div>').join('') : '') : '') +
    '<p class="muted">Net revenue and settlement are not verified. Receipt coverage does not establish payment or fulfillment completeness.</p>';

  const body = mount.querySelector('#analytics-body');
  if (!state.costs) { body.innerHTML = '<p class="muted">Loading…</p>'; return; }

  body.innerHTML = `
    <h2>Total spend: $${state.costs.totalUsd.toFixed(4)}</h2>
    <h3>By agent</h3>
    ${state.costs.byAgent.length === 0 ? '<p class="muted">No cost records yet.</p>' : state.costs.byAgent.map((a) => `
      <div class="card" style="cursor:default">
        <div class="meta">${escapeHtml(a.provider ?? 'unknown provider')} · ${escapeHtml(a.inputTokens)} in / ${escapeHtml(a.outputTokens)} out tokens</div>
        <div class="title">${escapeHtml(a.agentName)} — $${a.costUsd.toFixed(4)}</div>
      </div>
    `).join('')}
  `;
}

// ─── Terminal tab ────────────────────────────────────────────────────────────

function renderTerminalTab(mount) {
  mount.appendChild(el(`
    <div class="panel">
      <h2>Guarded terminal</h2>
      <p class="muted">Disabled by default (CONTROL_ROOM_TERMINAL_ENABLED). Loopback-only unless CONTROL_ROOM_TERMINAL_ALLOW_REMOTE is set.</p>
      <div class="row">
        <div><label>Project slug</label><input id="terminal-project-slug" value="${escapeHtml(state.terminal.projectSlug ?? '')}" /></div>
      </div>
      <div class="toolbar"><button id="terminal-load-commands">Load commands</button></div>
      <div id="terminal-commands"></div>
    </div>
    <div class="panel" id="terminal-run-panel" style="display:none"></div>
  `));

  mount.querySelector('#terminal-load-commands').addEventListener('click', () => {
    const slug = mount.querySelector('#terminal-project-slug').value.trim();
    guarded(async () => {
      state.terminal.projectSlug = slug;
      const data = await api(`/terminal/${encodeURIComponent(slug)}/commands`);
      state.terminal.commands = data.commands ?? [];
    });
  });

  const list = mount.querySelector('#terminal-commands');
  list.innerHTML = state.terminal.commands.length === 0
    ? '<p class="muted">No commands loaded.</p>'
    : state.terminal.commands.map((c) => `
      <div class="card" data-id="${escapeHtml(c.id)}">
        <div class="meta">risk: ${escapeHtml(c.risk)} · timeout ${escapeHtml(c.timeoutMs)}ms</div>
        <div class="title">${escapeHtml(c.label)}</div>
      </div>
    `).join('');

  list.querySelectorAll('.card').forEach((card) => {
    card.addEventListener('click', () => {
      state.terminal.selectedCommandId = card.dataset.id;
      state.terminal.lastRun = null;
      showTerminalRunForm(mount, card.dataset.id);
    });
  });

  // guarded() unconditionally re-renders the whole shell after every action,
  // including a terminal run — so the selection (and its result, below) must
  // live in state and be rebuilt here, not just written into the DOM inside
  // the submit handler. A DOM-only write is erased by that same re-render
  // before anyone could ever see it.
  if (state.terminal.selectedCommandId) {
    showTerminalRunForm(mount, state.terminal.selectedCommandId);
  }
}

function showTerminalRunForm(mount, commandId) {
  const panel = mount.querySelector('#terminal-run-panel');
  panel.style.display = 'block';
  const lastRun = state.terminal.lastRun?.commandId === commandId ? state.terminal.lastRun.result : null;
  panel.innerHTML = `
    <h3>Run ${escapeHtml(commandId)}</h3>
    <p class="muted">This legacy terminal accepts read-only commands only. Write or deploy actions require a separately authorized exact L99 ApprovalReceipt through the approved sandboxed executor; this form cannot grant that authority.</p>
    <form id="terminal-run-form">
      <label>Mission ID</label><input name="missionId" required />
      <label>Expected commit SHA (40 hex)</label><input name="expectedCommitSha" class="mono" required />
      <div style="margin-top:0.5rem"><button class="primary" type="submit">Run read-only check</button></div>
    </form>
    <div id="terminal-run-result">${lastRun ? `<pre>${escapeHtml(JSON.stringify(lastRun, null, 2))}</pre>` : ''}</div>
  `;
  panel.querySelector('#terminal-run-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = formValues(e.target);
    guarded(async () => {
      const result = await api(`/terminal/${encodeURIComponent(state.terminal.projectSlug)}/run`, {
        method: 'POST',
        body: JSON.stringify({
          commandId,
          missionId: values.missionId,
          expectedCommitSha: values.expectedCommitSha,
        }),
      });
      state.terminal.lastRun = { commandId, result };
    });
  });
}

// ─── boot ────────────────────────────────────────────────────────────────────

function render() {
  if (!state.session) return renderSignIn();
  return renderShell();
}

async function boot() {
  consumeHashSession();
  state.session = loadSession();
  render();

  if (!state.session) return;

  await guarded(async () => {
    // Let every read settle so a single failure cannot freeze the others at
    // their pre-load state; then surface every failure in one banner.
    const results = await Promise.allSettled([loadProjects(), loadMissions(), loadActivity(), loadL99(), loadPromptTemplates(), loadCosts(), loadAgents(), loadAuthorityLevels()]);
    const failures = results.filter((r) => r.status === 'rejected').map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));
    if (failures.length > 0) throw new Error([...new Set(failures)].join(' · '));
  });
}

boot();
