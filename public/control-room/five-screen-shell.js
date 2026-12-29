const SCREEN_KEY = 'fcr_founder_screen';
const VIEW_KEY = 'fcr_founder_view';
const PROOF_VIEW_KEY = 'fcr_founder_proof_view';
const CONTEXT_KEY = 'fcr_founder_context';
const STYLE_ID = 'fcr-five-screen-shell-style';

const SCREENS = [
  ['home', 'Home'],
  ['control', 'Control'],
  ['chief', 'Chief'],
  ['promptos', 'PromptOS'],
  ['proof', 'Proof'],
];

const CONTROL_VIEWS = [
  ['overview', 'Overview', 'projects'],
  ['work', 'Work', 'missions'],
  ['costs', 'Costs', 'analytics'],
  ['execution', 'Execution', 'terminal'],
];

// Truth Console remains an owned Proof surface, not a sixth primary screen.
const PROOF_VIEWS = [
  ['activity', 'Activity', 'activity'],
  ['truth-dashboard', 'Truth', 'truth-dashboard'],
  ['truth-claims', 'Claims', 'truth-claims'],
  ['truth-evidence', 'Evidence', 'truth-evidence'],
  ['truth-reconcile', 'Reconcile', 'truth-reconcile'],
  ['truth-attacks', 'Attacks', 'truth-attacks'],
  ['truth-world', 'World', 'truth-world'],
  ['truth-continuity', 'Continuity', 'truth-continuity'],
  ['truth-seo', 'SEO', 'truth-seo'],
  ['truth-ai-review', 'AI Review', 'truth-ai-review'],
  ['truth-legal-research', 'Legal Research', 'truth-legal-research'],
];

const LEGACY_ROUTE_MAP = {
  projects: { screen: 'control', view: 'overview' },
  missions: { screen: 'control', view: 'work' },
  analytics: { screen: 'control', view: 'costs' },
  terminal: { screen: 'control', view: 'execution' },
  l99: { screen: 'chief' },
  promptos: { screen: 'promptos' },
  activity: { screen: 'proof', view: 'activity' },
  ...Object.fromEntries(PROOF_VIEWS.slice(1).map(([id]) => [
    id, { screen: 'proof', view: id },
  ])),
};

const SCREEN_TO_LEGACY = {
  chief: 'l99',
  promptos: 'promptos',
  proof: 'activity',
};

const root = document.getElementById('root');
let applying = false;
let homeLoadToken = 0;
let shellObserver = null;
const restoreAttempts = new Set();
let restoringByScript = false;

function safeSessionGet(key) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}

function safeSessionSet(key, value) {
  try { sessionStorage.setItem(key, value); } catch { /* navigation still works */ }
}

function readContext() {
  try {
    const raw = safeSessionGet(CONTEXT_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeContext(patch) {
  const previous = readContext();
  const next = { ...previous, ...patch };
  if (Object.prototype.hasOwnProperty.call(patch, 'projectSlug')
    && patch.projectSlug !== previous.projectSlug
    && !Object.prototype.hasOwnProperty.call(patch, 'projectName')) {
    delete next.projectName;
  }
  for (const [key, value] of Object.entries(next)) {
    if (value === null || value === undefined || value === '') delete next[key];
  }
  safeSessionSet(CONTEXT_KEY, JSON.stringify(next));
  restoreAttempts.clear();
  return next;
}

function normalizedScreen(value) {
  return SCREENS.some(([id]) => id === value) ? value : 'home';
}

function normalizedView(screen, value) {
  if (screen === 'proof') {
    return PROOF_VIEWS.some(([id]) => id === value) ? value : 'activity';
  }
  return CONTROL_VIEWS.some(([id]) => id === value) ? value : 'overview';
}

function initialLocation() {
  const url = new URL(window.location.href);
  const legacy = url.searchParams.get('tab');
  if (legacy && LEGACY_ROUTE_MAP[legacy]) {
    const location = LEGACY_ROUTE_MAP[legacy];
    return { screen: location.screen, view: normalizedView(location.screen, location.view) };
  }

  const screen = normalizedScreen(url.searchParams.get('screen') || safeSessionGet(SCREEN_KEY));
  const storedView = screen === 'proof' ? safeSessionGet(PROOF_VIEW_KEY) : safeSessionGet(VIEW_KEY);
  const view = normalizedView(screen, url.searchParams.get('view') || storedView);
  return { screen, view };
}

let locationState = initialLocation();
safeSessionSet(SCREEN_KEY, locationState.screen);
safeSessionSet(locationState.screen === 'proof' ? PROOF_VIEW_KEY : VIEW_KEY, locationState.view);

function syncUrl() {
  const url = new URL(window.location.href);
  url.searchParams.delete('tab');
  url.searchParams.set('screen', locationState.screen);
  if (locationState.screen === 'control' || locationState.screen === 'proof') url.searchParams.set('view', locationState.view);
  else url.searchParams.delete('view');
  history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

function installStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .tabs[data-legacy-tabs="true"]{display:none!important}
    .founder-screen-nav{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:.35rem;padding:.55rem 1.25rem;border-bottom:1px solid var(--panel-border);background:rgba(15,17,21,.96);position:sticky;top:0;z-index:30}
    .founder-screen-nav button{min-width:0;border:0;border-radius:.7rem;background:transparent;color:var(--muted);padding:.7rem .55rem;font-weight:700}
    .founder-screen-nav button[aria-current="page"]{color:var(--text);background:#20242d;box-shadow:inset 0 -2px 0 var(--accent)}
    .founder-context{display:flex;align-items:center;justify-content:space-between;gap:.75rem;flex-wrap:wrap;margin:0 auto .8rem;max-width:1100px;padding:.7rem .9rem;border:1px solid var(--panel-border);border-radius:10px;background:#12151b;color:var(--muted);font-size:.8rem}
    .founder-context strong{color:var(--text)}
    .founder-screen-intro{margin-bottom:1rem;padding:1rem;border:1px solid var(--panel-border);border-radius:12px;background:linear-gradient(145deg,#171a21,#12151b)}
    .founder-screen-intro .eyebrow{margin:0 0 .4rem;color:var(--accent);font-size:.72rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
    .founder-screen-intro h2{margin:.1rem 0 .35rem;font-size:1.15rem}
    .founder-screen-intro p{margin:.25rem 0;color:var(--muted);line-height:1.5}
    .founder-subnav{display:flex;gap:.4rem;flex-wrap:wrap;margin:.75rem 0 1rem}
    .founder-subnav button[aria-current="page"]{border-color:var(--accent);color:var(--text);background:#20242d}
    .founder-home{flex:1;padding:1.25rem;max-width:1100px;width:100%;margin:0 auto}
    .founder-home-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.75rem;margin:1rem 0}
    .founder-home-card{padding:.9rem;border:1px solid var(--panel-border);border-radius:10px;background:var(--panel)}
    .founder-home-card small{display:block;color:var(--muted);margin-bottom:.3rem}
    .founder-home-card strong{font-size:1.15rem}
    .founder-next-gate{padding:1rem;border:1px solid rgba(79,209,197,.4);border-radius:12px;background:rgba(79,209,197,.06)}
    .founder-quick-actions{display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.8rem}
    .founder-proof-links{display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.7rem}
    .founder-proof-links a{display:inline-flex;padding:.5rem .75rem;border:1px solid var(--panel-border);border-radius:8px;text-decoration:none;color:var(--text)}
    .founder-proof-links a:hover{border-color:var(--accent)}
    .founder-home-split{display:grid;grid-template-columns:1.3fr 1fr;gap:.75rem;margin-top:.75rem;align-items:start}
    .founder-activity-feed,.founder-chief-widget{padding:1rem;border:1px solid var(--panel-border);border-radius:12px;background:var(--panel)}
    .founder-activity-list{list-style:none;margin:.6rem 0 0;padding:0;display:grid;gap:.1rem}
    .founder-activity-list li{display:grid;grid-template-columns:1fr auto;gap:.2rem .6rem;align-items:baseline;padding:.5rem 0;border-top:1px solid var(--panel-border)}
    .founder-activity-list li:first-child{border-top:0}
    .founder-activity-list .meta{grid-column:1/-1;color:var(--muted);font-size:.78rem}
    .founder-activity-list .pill{font-size:.68rem;color:var(--muted);border:1px solid var(--panel-border);border-radius:999px;padding:.15rem .5rem;white-space:nowrap;justify-self:end}
    .founder-chief-log{color:var(--muted);font-size:.86rem;line-height:1.5;margin:.6rem 0 .8rem}
    .founder-chief-form{display:flex;gap:.5rem}
    .founder-chief-form input{flex:1;min-height:2.5rem;padding:.5rem .7rem;border-radius:8px;border:1px solid var(--panel-border);background:transparent;color:var(--text)}
    .founder-chief-form input:disabled,.founder-chief-form button:disabled{opacity:.55}
    @media(max-width:760px){
      .founder-screen-nav{padding:.45rem;gap:.18rem}
      .founder-screen-nav button{padding:.6rem .2rem;font-size:.74rem}
      .founder-home,.content{padding:.75rem}
      .founder-home-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
      .founder-home-split{grid-template-columns:1fr}
    }
  `;
  document.head.appendChild(style);
}

function legacyButton(tab) {
  return document.querySelector(`.tabs[data-legacy-tabs="true"] button[data-tab="${tab}"]`)
    || document.querySelector(`.tabs button[data-tab="${tab}"]`);
}

function activeLegacyTab() {
  return document.querySelector('.tabs button.active')?.dataset?.tab || null;
}

function activateLegacy(tab) {
  const button = legacyButton(tab);
  if (!(button instanceof HTMLButtonElement)) return false;
  if (activeLegacyTab() === tab) return true;
  button.click();
  return true;
}

function setLocation(screen, view = null) {
  const selectedScreen = normalizedScreen(screen);
  const viewKey = selectedScreen === 'proof' ? PROOF_VIEW_KEY : VIEW_KEY;
  locationState = {
    screen: selectedScreen,
    view: normalizedView(selectedScreen, view || safeSessionGet(viewKey)),
  };
  safeSessionSet(SCREEN_KEY, locationState.screen);
  safeSessionSet(viewKey, locationState.view);
  restoreAttempts.clear();
  syncUrl();
  applyShell();
}

window.__FCR_FIVE_SCREEN_NAVIGATE__ = ({ screen, view = null, context = null } = {}) => {
  if (context && typeof context === 'object' && !Array.isArray(context)) writeContext(context);
  setLocation(screen, view);
};

function makeButton(label, current, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  if (current) button.setAttribute('aria-current', 'page');
  button.addEventListener('click', onClick);
  return button;
}

function ensurePrimaryNav(shell, legacyTabs) {
  legacyTabs.dataset.legacyTabs = 'true';
  let nav = shell.querySelector('.founder-screen-nav');
  if (!nav) {
    nav = document.createElement('nav');
    nav.className = 'founder-screen-nav';
    nav.setAttribute('aria-label', 'Founder Control Room screens');
    legacyTabs.insertAdjacentElement('afterend', nav);
  }
  nav.replaceChildren(...SCREENS.map(([id, label]) => makeButton(
    label,
    locationState.screen === id,
    () => setLocation(id),
  )));
  return nav;
}

function contextLabel() {
  const context = readContext();
  const project = context.projectName || context.projectSlug || 'No project selected';
  const mission = context.missionTitle || context.missionId || 'No mission selected';
  return { project, mission, hasProject: Boolean(context.projectSlug), hasMission: Boolean(context.missionId) };
}

function installContextRibbon(content) {
  content.querySelector('.founder-context')?.remove();
  if (locationState.screen === 'home') return;
  const label = contextLabel();
  const ribbon = document.createElement('div');
  ribbon.className = 'founder-context';
  ribbon.innerHTML = `<span><strong>Working on:</strong> ${escapeText(label.project)}${label.hasMission ? ` / ${escapeText(label.mission)}` : ''}</span><span>${label.hasProject ? 'Context follows you across screens' : 'Choose a project in Control'}</span>`;
  content.prepend(ribbon);
}

function escapeText(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));
}

function introMarkup(screen) {
  if (screen === 'control') {
    return `<div class="founder-screen-intro"><p class="eyebrow">Control</p><h2>Control the project, not the codebase map.</h2><p>Keep project reality, active work, spend, and guarded execution under one persistent project context.</p></div>`;
  }
  if (screen === 'chief') {
    return `<div class="founder-screen-intro"><p class="eyebrow">Chief</p><h2>Decide what should happen next.</h2><p>Reality, options, attack, recommendation, then founder decision. L99 is an operating method here, not a competing destination.</p><div class="founder-proof-links"><a href="/control-room/futureyou-v8.html">FutureYou</a><a href="/control-room/goalfix.html">Goalfix</a><a href="/control-room/capabilities.html">Capabilities</a></div></div>`;
  }
  if (screen === 'promptos') {
    return `<div class="founder-screen-intro"><p class="eyebrow">PromptOS</p><h2>Turn instructions into reusable operating intelligence.</h2><p>Prompts and versions stay here. Workflows, execution, projects, and skills remain connected through the Founder Stack.</p></div>`;
  }
  if (screen === 'proof') {
    return `<div class="founder-screen-intro"><p class="eyebrow">Proof</p><h2>What actually happened?</h2><p>History is evidence, not authority. Runtime identity, releases, browser receipts, and evidence-trust surfaces must agree before a green claim survives.</p><div class="founder-proof-links"><a href="/control-room/evidence-trust.html">Evidence trust plane</a><a href="/control-room/notifications">Success notifications</a><a href="/version">Runtime identity</a></div></div>`;
  }
  return '';
}

function installIntro(content) {
  content.querySelector('.founder-screen-intro')?.remove();
  const markup = introMarkup(locationState.screen);
  if (!markup) return;
  const template = document.createElement('template');
  template.innerHTML = markup;
  const ribbon = content.querySelector('.founder-context');
  if (ribbon) ribbon.insertAdjacentElement('afterend', template.content.firstElementChild);
  else content.prepend(template.content);
}

function installViewSubnav(content) {
  content.querySelector('.founder-subnav')?.remove();
  if (locationState.screen !== 'control' && locationState.screen !== 'proof') return;
  const screen = locationState.screen;
  const views = screen === 'proof' ? PROOF_VIEWS : CONTROL_VIEWS;
  const nav = document.createElement('nav');
  nav.className = 'founder-subnav';
  nav.setAttribute('aria-label', screen === 'proof' ? 'Proof views' : 'Control views');
  for (const [id, label] of views) {
    const button = makeButton(label, locationState.view === id, () => setLocation(screen, id));
    button.dataset[screen === 'proof' ? 'proofView' : 'controlView'] = id;
    nav.appendChild(button);
  }
  const intro = content.querySelector('.founder-screen-intro');
  if (intro) intro.insertAdjacentElement('afterend', nav);
  else content.prepend(nav);
}

function desiredLegacyTab() {
  if (locationState.screen === 'control') {
    return CONTROL_VIEWS.find(([id]) => id === locationState.view)?.[2] || 'projects';
  }
  if (locationState.screen === 'proof') {
    return PROOF_VIEWS.find(([id]) => id === locationState.view)?.[2] || 'activity';
  }
  return SCREEN_TO_LEGACY[locationState.screen] || null;
}

function missionNextGate(status) {
  const gates = {
    proposed: 'Run the create-branch proof gate before execution.',
    sandboxed: 'Implement the bounded change and collect required checks.',
    in_review: 'Resolve review findings and bind fresh proof to the exact head.',
    approved: 'Founder-authorized exact-head execution is the next gate.',
    integrated: 'Verify deployment and runtime identity before calling it live.',
    deployed: 'Inspect runtime and browser proof for the deployed candidate.',
    rejected: 'Revise the mission from current evidence before retrying.',
    rolled_back: 'Re-establish current reality before starting a successor mission.',
  };
  return gates[status] || 'Choose one bounded mission and establish its current reality.';
}

function unwrapApiData(value) {
  return value && value.success === true && value.data ? value.data : value;
}

async function apiJson(path) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  return unwrapApiData(await response.json());
}

// A bounded founder-only recorded-verification bar, never a launch percentage.
function mountPortfolioProgress(mount) {
  const section = document.createElement('section'); section.className = 'panel';
  section.setAttribute('aria-label','Portfolio launch evidence');
  const head=document.createElement('div'); head.className='panel-head';
  const title=document.createElement('h2'); title.textContent='Portfolio progress';
  const refresh=document.createElement('button'); refresh.type='button'; refresh.textContent='Refresh evidence';
  head.append(title,refresh); section.append(head);
  const status=document.createElement('p'); status.setAttribute('role','status'); section.append(status);
  const details=document.createElement('div'); section.append(details);
  const row=(label,value)=>{const p=document.createElement('p');p.textContent=label+': '+value;details.append(p);};
  const unknown=()=>{row('Exact-main CI','Unknown — current checks and skips not established');row('Deployment','Unknown — no matching deployment census');row('Verified runtime','Unknown — no independent journey census');};
  async function read(){
    refresh.disabled=true; details.replaceChildren(); status.textContent='Reading registered repository scan evidence…';
    try {
      const data=await apiJson('/dashboard/portfolio-progress'); if(!section.isConnected)return;
      const a=data?.audit,n=data?.registered, valid=x=>Number.isSafeInteger(x)&&x>=0;
      if(data?.schema!=='fcr/portfolio-progress@2'||data.scope!=='verification_enabled_registered_github_repositories'||data.completePortfolioInventory!==false||data.releaseAuthority!==false||!valid(n)||!['observed','partial'].includes(a?.state)||![a?.freshRecorded,a?.activeScanObserved,a?.activeScanPassed,a?.activeScanAttention,a?.activeScanPendingFinalization,a?.authenticatedPackets,a?.packetWarning,a?.packetFailed,a?.unknown].every(valid)||a.activeScanPassed+a.activeScanAttention!==a.activeScanObserved||a.activeScanPendingFinalization>a.activeScanAttention||a.packetWarning+a.packetFailed!==a.authenticatedPackets||a.activeScanObserved+a.authenticatedPackets!==a.freshRecorded||a.freshRecorded+a.unknown!==n||a.receiptReadComplete!==(a.state==='observed')||a.skipped!==null||data.exactMainCi?.state!=='unknown'||data.deployment?.state!=='unknown'||data.runtime?.state!=='unknown'||!Number.isFinite(Date.parse(data.observedAt)))throw Error('invalid progress');
      status.textContent='Observed '+data.observedAt+' · Verification-enabled registered GitHub repositories only; full portfolio inventory is not established.';
      row('Fresh recorded verification evidence',a.freshRecorded+' / '+n+(a.state==='partial'?' (partial receipt read)':''));
      if(n>0){const bar=document.createElement('progress');bar.max=n;bar.value=a.freshRecorded;bar.setAttribute('aria-label','Fresh recorded repository verification coverage');bar.setAttribute('style','display:block;width:min(100%,28rem);height:12px');details.append(bar);}
      row('Provider active-scan observations',a.activeScanObserved+' · '+a.activeScanPassed+' recorded passed · '+a.activeScanAttention+' warning/failed ('+a.activeScanPendingFinalization+' pending finalization)');
      row('Authenticated inbound repo_ping packets',a.authenticatedPackets+' · '+a.packetWarning+' warning · '+a.packetFailed+' failed (self-reported, not independent scans)');
      row('Unknown or stale',String(a.unknown));
      row('Skipped scan count','Not established'); unknown();
      row('Launch readiness','Not established. Recorded scans or packets do not prove current CI, deployment, runtime or approval.');
    } catch { if(section.isConnected){details.replaceChildren();status.textContent='Portfolio evidence unavailable. No current coverage percentage established.';row('Audit coverage','Unknown');unknown();} }
    finally { refresh.disabled=false; }
  }
  refresh.addEventListener('click',read);mount.append(section);read();
}

function mountOperationsDashboard(mount) {
  const template = document.createElement('template');
  template.innerHTML = '<section class="panel" aria-labelledby="operations-heading"><div class="panel-head"><h2 id="operations-heading">Operations</h2><button type="button" data-operations-refresh>Refresh provider data</button></div><p role="status" data-operations-status>Reading authorized provider evidence on opening…</p><div data-operations-results></div></section>';
  const panel = template.content.firstElementChild;
  const button = panel.querySelector('[data-operations-refresh]');
  const status = panel.querySelector('[data-operations-status]');
  const results = panel.querySelector('[data-operations-results]');
  const labels = { linear:'Linear', vercel:'Vercel', cloudflare:'Cloudflare', runtimeErrors:'Invocation error metrics', errorLogs:'Error telemetry', github:'GitHub', stripe:'Stripe', growth:'Website growth (GA4)', youtube:'YouTube analytics', facebook:'Facebook Page media views', calendar:'Calendar availability', meetings:'Scheduled work meetings', granola:'Granola' };
  async function readOperations() {
    if (button.disabled || !panel.isConnected) return;
    button.disabled = true;
    results.replaceChildren();
    status.textContent = 'Reading configured providers…';
    try {
      const snapshot = await apiJson('/dashboard/operations');
      if (snapshot?.schema !== 'fcr/operations@1' || !snapshot.sections) throw new Error('Unexpected response');
      if (!panel.isConnected) return;
      let allObserved = true;
      for (const [key, label] of Object.entries(labels)) {
        const section = snapshot.sections[key];
        const card = document.createElement('section');
        const heading = document.createElement('h3');
        heading.textContent = label;
        const message = document.createElement('p');
        const state = ['observed','partial','unavailable','not_configured'].includes(section?.status) ? section.status : 'unavailable';
        allObserved &&= state === 'observed';
        card.dataset.truth = state;
        message.textContent = state.replaceAll('_',' ') + (section?.observedAt ? ' · ' + section.observedAt : '');
        card.append(heading, message);
        if ((state === 'observed' || state === 'partial') && section?.data) {
          const details = document.createElement('pre');
          details.style.whiteSpace = 'pre-wrap';
          details.style.overflowWrap = 'anywhere';
          details.textContent = JSON.stringify(section.data, null, 2);
          card.append(details);
        }
        results.append(card);
      }
      const gaps = Array.isArray(snapshot.coverageGaps) ? snapshot.coverageGaps : [];
      status.textContent = allObserved
        ? 'Bounded provider reads observed. Full integration and release proof remain unverified.'
        : 'Integration incomplete: one or more providers lack complete current evidence.';
      if (gaps.length) {
        const note = document.createElement('p');
        note.textContent = 'Outstanding coverage: ' + gaps.map(gap => String(gap).replaceAll('_',' ')).join('; ');
        results.append(note);
      }
    } catch {
      if (panel.isConnected) status.textContent = 'Provider dashboard unavailable. No live data verified.';
    } finally {
      button.disabled = false;
    }
  }
  button.addEventListener('click', readOperations);
  mount.append(panel);
  void readOperations();
}

function mountPrivateMessages(home) {
  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.setAttribute('data-private-messages', '');
  panel.setAttribute('aria-labelledby', 'private-messages-title');
  panel.innerHTML = '<div class="panel-head"><h2 id="private-messages-title">Messages &amp; Integrations</h2><button type="button" data-refresh-messages>Refresh inbox</button></div><p class="muted">Private review inbox · SignalLoop drafts require independent FCR approval. Nothing here authorizes publication.</p><p role="status" data-message-status>Loading review inbox…</p><div data-review-messages></div><div class="founder-quick-actions"><a href="/control-room/content-manager.html">Content manager</a><a href="/control-room/notifications">Workflow notifications</a><a href="/control-room/plugin-center.html">Connected tools</a></div>';
  const button = panel.querySelector('[data-refresh-messages]');
  const status = panel.querySelector('[data-message-status]');
  const list = panel.querySelector('[data-review-messages]');
  async function refresh() {
    button.disabled = true;
    list.replaceChildren();
    status.textContent = 'Reading review inbox…';
    try {
      const result = await apiJson('/dashboard/signalloop-review-inbox');
      if (result?.schema !== 'fcr/signalloop-review-inbox@1' || result.publication !== 'not-authorized' || !Array.isArray(result.items)) throw new Error('Unexpected review response');
      if (!panel.isConnected) return;
      status.textContent = result.items.length ? 'Showing ' + result.items.length + ' latest review drafts (up to 50).' : 'No SignalLoop review drafts returned.';
      for (const item of result.items) {
        const card = document.createElement('details');
        card.className = 'founder-home-card';
        const title = document.createElement('summary');
        title.textContent = 'SignalLoop · ' + String(item.platform || 'Unknown channel') + ' · Draft';
        const message = document.createElement('p');
        message.style.whiteSpace = 'pre-wrap';
        message.style.overflowWrap = 'anywhere';
        message.textContent = typeof item.caption === 'string' ? item.caption : 'Draft text unavailable.';
        const note = document.createElement('p');
        note.className = 'muted';
        note.textContent = 'Independent review and account approval required. ' + (typeof item.status_note === 'string' ? item.status_note : '');
        const time = document.createElement('small');
        time.textContent = 'Updated: ' + (typeof item.updated_at === 'string' ? item.updated_at : 'unknown');
        card.append(title, message, note, time);
        list.append(card);
      }
    } catch {
      if (panel.isConnected) status.textContent = 'Review inbox unavailable. No live message count verified.';
    } finally {
      button.disabled = false;
    }
  }
  button.addEventListener('click', refresh);
  home.append(panel);
  void refresh();
}

async function renderHome(home, content) {
  const token = ++homeLoadToken;
  // Move the actual authenticated legacy composer, including its listeners.
  // The async dashboard may replace only its own content, never this node.
  const composer = content.querySelector('[data-home-founder-chat]') ??
    home.querySelector(':scope > [data-home-founder-chat]');
  const dashboard = document.createElement('div');
  dashboard.className = 'founder-home-dashboard';
  dashboard.innerHTML = `<div class="founder-screen-intro"><p class="eyebrow">Home</p><h2>What needs you now?</h2><p>Portfolio reality, the current blocker, and one next gate. Tools stay subordinate to the decision.</p></div><p class="muted">Loading current founder reality…</p>`;
  if (composer instanceof HTMLElement) {
    home.replaceChildren(composer, dashboard);
    composer.querySelector('[data-founder-chat-thread]')?.dispatchEvent(new Event('founder-chat-mounted'));
  } else home.replaceChildren(dashboard);

  try {
    const [projectsBody, tasksBody, activityBody, versionBody] = await Promise.all([
      apiJson('/projects'),
      apiJson('/dashboard/tasks'),
      apiJson('/dashboard/activity'),
      apiJson('/version'),
    ]);
    if (token !== homeLoadToken || locationState.screen !== 'home') return;

    const projects = projectsBody?.projects ?? [];
    const tasks = tasksBody?.tasks ?? [];
    const activity = activityBody?.activity ?? [];
    const activeTasks = tasks.filter((task) => !['deployed', 'rejected', 'rolled_back'].includes(task.status));
    const context = readContext();
    const selectedMission = tasks.find((task) => task.id === context.missionId) || activeTasks[0] || null;
    const needsFounder = tasks.filter((task) => ['in_review', 'approved'].includes(task.status)).length;
    const runtimeSha = typeof versionBody?.gitSha === 'string' ? versionBody.gitSha.slice(0, 12) : 'unverified';
    const nextGate = selectedMission ? missionNextGate(selectedMission.status) : 'Choose the project or mission that matters most now.';

    dashboard.innerHTML = `
      <div class="founder-screen-intro"><p class="eyebrow">Home</p><h2>What needs you now?</h2><p>Portfolio reality, the current blocker, and one next gate. Tools stay subordinate to the decision.</p></div>
      <div class="founder-home-grid">
        <div class="founder-home-card"><small>Projects</small><strong>${projects.length}</strong></div>
        <div class="founder-home-card"><small>Active work</small><strong>${activeTasks.length}</strong></div>
        <div class="founder-home-card"><small>Needs founder</small><strong>${needsFounder}</strong></div>
        <div class="founder-home-card"><small>Runtime SHA</small><strong class="mono">${escapeText(runtimeSha)}</strong></div>
      </div>
      <div class="founder-next-gate">
        <small class="muted">NEXT GATE</small>
        <h3>${escapeText(selectedMission?.title || 'Select current work')}</h3>
        <p>${escapeText(nextGate)}</p>
        <p class="muted">Recent evidence events: ${activity.length}</p>
        <div class="founder-quick-actions"><button type="button" data-home-target="control">Open Control</button><button type="button" data-home-target="proof">Inspect Proof</button></div>
      </div>
        <div class="founder-activity-feed">
          <small class="muted">RECENT ACTIVITY</small>
          <ul class="founder-activity-list">${activity.slice(0, 6).map((event) => `<li><strong>${escapeText(event.event_type || 'event')}</strong><span class="pill">${escapeText(event.severity || 'info')}</span><span class="meta">${escapeText(event.project?.name || event.project?.slug || 'Unassigned')} · ${escapeText(event.created_at ? new Date(event.created_at).toLocaleString() : 'unknown time')}</span></li>`).join('')}</ul>
          ${activity.length === 0 ? '<p class="muted">No recent activity yet.</p>' : ''}
        </div>
    `;
    dashboard.querySelectorAll('[data-home-target]').forEach((button) => {
      button.addEventListener('click', () => setLocation(button.dataset.homeTarget));
    });
    mountPrivateMessages(dashboard);
    mountPortfolioProgress(dashboard);
    mountOperationsDashboard(dashboard);
  } catch (error) {
    if (token !== homeLoadToken || locationState.screen !== 'home') return;
    dashboard.innerHTML += `<p class="error">Home reality could not be established: ${escapeText(error instanceof Error ? error.message : String(error))}</p>`;
    mountPrivateMessages(dashboard);
    mountPortfolioProgress(dashboard);
    mountOperationsDashboard(dashboard);
  }
}

function showHome(shell, content) {
  content.hidden = true;
  let home = shell.querySelector('.founder-home');
  if (!home) {
    home = document.createElement('section');
    home.className = 'founder-home';
    content.insertAdjacentElement('beforebegin', home);
  }
  home.hidden = false;
  if (home.dataset.loadState === 'loading' || home.dataset.loadState === 'loaded') return;
  home.dataset.loadState = 'loading';
  void renderHome(home, content).finally(() => {
    if (locationState.screen === 'home') home.dataset.loadState = 'loaded';
  });
}

function showLegacyContent(shell, content) {
  const home = shell.querySelector('.founder-home');
  if (home instanceof HTMLElement) {
    if (!home.hidden) homeLoadToken += 1;
    home.hidden = true;
    delete home.dataset.loadState;
  }
  content.hidden = false;
  installContextRibbon(content);
  installIntro(content);
  installViewSubnav(content);
}

function maybeRestoreContext() {
  if (locationState.screen !== 'control') return;
  const context = readContext();
  if (locationState.view === 'overview' && context.projectSlug) {
    const key = `project:${context.projectSlug}`;
    const card = [...document.querySelectorAll('#project-list .card[data-slug]')]
      .find((candidate) => candidate.dataset.slug === context.projectSlug);
    const renderedSlug = document.querySelector('#project-detail h2 .mono')?.textContent?.trim();
    const detail = document.querySelector('#project-detail');
    if (renderedSlug && renderedSlug !== `(${context.projectSlug})` && detail instanceof HTMLElement) {
      detail.style.display = 'none';
    }
    if (restoreAttempts.has(key)) return;
    if (card instanceof HTMLElement && renderedSlug !== `(${context.projectSlug})`) {
      restoreAttempts.add(key);
      restoringByScript = true;
      try { card.click(); } finally { restoringByScript = false; }
    }
  }
  if (locationState.view === 'work' && context.missionId) {
    const key = `mission:${context.missionId}`;
    if (restoreAttempts.has(key)) return;
    const card = [...document.querySelectorAll('#mission-lanes .card[data-id]')]
      .find((candidate) => candidate.dataset.id === context.missionId);
    const detail = document.querySelector('#mission-detail');
    const displayedMissionId = detail?.dataset?.missionId ?? null;
    if (displayedMissionId && displayedMissionId !== context.missionId && detail instanceof HTMLElement) {
      detail.style.display = 'none';
    }
    if (card instanceof HTMLElement && displayedMissionId !== context.missionId) {
      restoreAttempts.add(key);
      restoringByScript = true;
      try { card.click(); } finally { restoringByScript = false; }
    }
  }
}

function captureContext(event) {
  // Programmatic restore must never count as a new founder selection.
  if (restoringByScript) return;
  const projectCard = event.target instanceof Element ? event.target.closest('#project-list .card[data-slug]') : null;
  if (projectCard instanceof HTMLElement) {
    const title = projectCard.querySelector('.title')?.textContent?.trim() || '';
    writeContext({
      projectSlug: projectCard.dataset.slug,
      projectName: title.replace(/\s*\([^)]*\)\s*$/, ''),
      missionId: null,
      missionTitle: null,
    });
    return;
  }

  const missionCard = event.target instanceof Element ? event.target.closest('#mission-lanes .card[data-id]') : null;
  if (missionCard instanceof HTMLElement) {
    const meta = missionCard.querySelector('.meta')?.textContent?.trim() || '';
    const projectSlug = meta.split('·')[0]?.trim() || null;
    writeContext({
      projectSlug,
      missionId: missionCard.dataset.id,
      missionTitle: missionCard.querySelector('.title')?.textContent?.trim() || null,
    });
  }
}

function shellParts() {
  const shell = root?.querySelector('.shell');
  const legacyTabs = shell?.querySelector('.tabs');
  const content = shell?.querySelector('.content');
  return shell instanceof HTMLElement && legacyTabs instanceof HTMLElement && content instanceof HTMLElement
    ? { shell, legacyTabs, content }
    : null;
}

function shellNeedsSelfHeal() {
  const parts = shellParts();
  if (!parts) return false;
  const nav = parts.shell.querySelector('.founder-screen-nav');
  if (!(nav instanceof HTMLElement)) return true;
  const expectedLabel = SCREENS.find(([id]) => id === locationState.screen)?.[1];
  return Boolean(expectedLabel)
    && nav.querySelector('button[aria-current="page"]')?.textContent?.trim() !== expectedLabel;
}

function applyShell(isRecovery = false) {
  if (applying || !root) return;
  const initial = shellParts();
  if (!initial) return;

  applying = true;
  shellObserver?.disconnect();
  try {
    installStyles();

    if (locationState.screen === 'home') {
      if (activeLegacyTab() !== 'home') activateLegacy('home');
      const final = shellParts();
      if (!final) return;
      ensurePrimaryNav(final.shell, final.legacyTabs);
      showHome(final.shell, final.content);
      return;
    }

    const target = desiredLegacyTab();
    if (target && activeLegacyTab() !== target) {
      activateLegacy(target);
    }

    // Legacy tab activation calls app.js render(), which rebuilds the entire
    // .shell under #root. Always reacquire live DOM references after that
    // compatibility render before installing five-screen chrome or context.
    const final = shellParts();
    if (!final) return;
    ensurePrimaryNav(final.shell, final.legacyTabs);
    showLegacyContent(final.shell, final.content);
    maybeRestoreContext();
  } finally {
    applying = false;
    if (root && shellObserver) shellObserver.observe(root, { childList: true, subtree: true });
    // A compatibility render can remove the nav while observation is paused.
    // Try once after reconnecting; a persistently broken DOM must not starve the page.
    if (!isRecovery && shellNeedsSelfHeal()) {
      queueMicrotask(() => {
        if (!applying && shellNeedsSelfHeal()) applyShell(true);
      });
    }
  }
}

syncUrl();
document.addEventListener('click', captureContext, true);

if (root) {
  shellObserver = new MutationObserver(() => queueMicrotask(applyShell));
  shellObserver.observe(root, { childList: true, subtree: true });
}

applyShell();