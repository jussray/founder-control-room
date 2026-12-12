import { installMissionBoard } from './mission-board.js';
import { installProjectShellUi } from './project-shell-ui.js';
import { installTruthConsole } from './truth-console.js';

const PENDING_TAB_KEY = 'fcr_pending_tab';
const CONVEYOR_CONTRACT = 'founder-control-room/n8n-conveyor@v3';
const ALLOWED_TABS = new Set([
  'projects',
  'missions',
  'activity',
  'l99',
  'promptos',
  'analytics',
  'terminal',
  'truth-dashboard',
  'truth-claims',
  'truth-evidence',
  'truth-reconcile',
  'truth-attacks',
  'truth-world',
  'truth-continuity',
  'truth-seo',
  'truth-ai-review',
  'truth-legal-research',
]);

const READINESS_COPY = {
  'not-configured': 'n8n not configured',
  'ready-for-probe': 'n8n configured · live probe required',
  'enabled-awaiting-proof': 'n8n enabled · live proof missing',
  'enabled-live-verified': 'n8n live · exact-head receipt verified',
};

function safeSessionGet(key) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function safeSessionSet(key, value) {
  try { sessionStorage.setItem(key, value); } catch { /* links still work */ }
}
function safeSessionRemove(key) {
  try { sessionStorage.removeItem(key); } catch { /* no-op */ }
}
function setConveyorReadiness(state, label) {
  const status = document.querySelector('[data-conveyor-readiness]');
  const text = document.querySelector('[data-conveyor-readiness-label]');
  if (!(status instanceof HTMLElement) || !(text instanceof HTMLElement)) return;
  status.dataset.state = state;
  text.textContent = label;
}
function readinessCopy(readiness) {
  if (readiness?.state === 'enabled-awaiting-proof') {
    if (readiness?.proof?.state === 'stale-head') return 'n8n enabled · prior proof stale';
    if (readiness?.proof?.state === 'readback-unavailable') return 'n8n enabled · proof readback unavailable';
    if (readiness?.proof?.state === 'runtime-sha-unavailable') return 'n8n enabled · runtime SHA unavailable';
  }
  return READINESS_COPY[readiness?.state] ?? null;
}
let readinessRequestId = 0;
async function refreshConveyorReadiness() {
  const requestId = ++readinessRequestId;
  setConveyorReadiness('checking', 'Checking n8n readiness…');
  try {
    const response = await fetch('/automation/conveyor/', { method: 'GET', cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (requestId !== readinessRequestId) return;
    if (response.status === 401) { setConveyorReadiness('signed-out', 'Sign in to check n8n readiness'); return; }
    if (!response.ok) throw new Error(`readiness request failed with HTTP ${response.status}`);
    const body = await response.json();
    if (requestId !== readinessRequestId) return;
    if (body?.contract !== CONVEYOR_CONTRACT) { setConveyorReadiness('error', 'n8n contract mismatch'); return; }
    const state = body?.readiness?.state;
    const label = readinessCopy(body?.readiness);
    if (!label) { setConveyorReadiness('error', 'n8n readiness unavailable'); return; }
    setConveyorReadiness(state, label);
  } catch {
    if (requestId === readinessRequestId) setConveyorReadiness('error', 'n8n readiness unavailable');
  }
}

function installCoworkLane() {
  if (document.querySelector('[data-lane="cowork"]')) return;

  const codeLane = document.querySelector('[data-lane="code"]');
  if (!(codeLane instanceof HTMLElement)) return;

  const projectHandoff = codeLane.nextElementSibling;
  if (!(projectHandoff instanceof HTMLElement) || !projectHandoff.classList.contains('handoff')) return;

  const intoCowork = document.createElement('div');
  intoCowork.className = 'handoff';
  intoCowork.textContent = 'Verified code + repository context becomes the Cowork task';

  const coworkLane = document.createElement('section');
  coworkLane.className = 'stack-lane';
  coworkLane.dataset.lane = 'cowork';
  coworkLane.setAttribute('aria-labelledby', 'stack-cowork');
  coworkLane.innerHTML = `
    <h2 class="lane-heading" id="stack-cowork"><span class="lane-number">3C</span>Cowork</h2>
    <div class="lane-flow">
      <a class="stage" href="/control-room/github-workspace.html"><small>Ground</small>Shared GitHub source</a>
      <span class="stage"><small>Connect</small>Claude GitHub connector required</span>
      <span class="stage"><small>Delegate</small>Claude Cowork</span>
      <a class="stage" href="/control-room/?tab=missions"><small>Council</small>Founder AI Council</a>
      <a class="stage" href="/control-room/github-workspace.html"><small>Build</small>Repository workspace</a>
      <span class="stage"><small>Proof</small>FCR receipt adapter not wired</span>
    </div>
  `;

  const outOfCowork = document.createElement('div');
  outOfCowork.className = 'handoff';
  outOfCowork.textContent = 'Cowork changes return through GitHub commit / PR evidence; FCR receipt binding remains separate';

  codeLane.after(intoCowork, coworkLane, outOfCowork);
}

function setFriendIntakeLinkAvailability(link, enabled) {
  link.hidden = !enabled;
  link.style.display = enabled ? '' : 'none';
}

async function refreshFriendIntakeAvailability() {
  const link = document.querySelector('[data-friend-intake-link]');
  if (!(link instanceof HTMLAnchorElement)) return;
  setFriendIntakeLinkAvailability(link, false);
  try {
    const response = await fetch('/friend-intake/status', { method: 'GET', cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!response.ok) return;
    const body = await response.json();
    setFriendIntakeLinkAvailability(link, body?.enabled === true);
  } catch {
    setFriendIntakeLinkAvailability(link, false);
  }
}

function requestedTabFromUrl() {
  const tab = new URL(window.location.href).searchParams.get('tab');
  return tab && ALLOWED_TABS.has(tab) ? tab : null;
}
function activateTab(tab) {
  const fiveScreenNavigate = window.__FCR_FIVE_SCREEN_NAVIGATE__;
  if (typeof fiveScreenNavigate === 'function' && tab.startsWith('truth-')) {
    fiveScreenNavigate({ screen: 'proof', view: tab });
    safeSessionRemove(PENDING_TAB_KEY);
    return true;
  }

  const button = document.querySelector(`.tabs button[data-tab="${tab}"]`);
  if (!(button instanceof HTMLButtonElement)) return false;
  button.click();
  safeSessionRemove(PENDING_TAB_KEY);
  // Before the five-screen adapter exists, keep the legacy deep link intact so
  // its initial-location pass can consume the intended route. Once the adapter
  // exists, truth deep links above must use it directly instead of rebuilding
  // the legacy shell and deleting the primary founder navigation.
  return true;
}
installTruthConsole();

const requestedTab = requestedTabFromUrl();
if (requestedTab) safeSessionSet(PENDING_TAB_KEY, requestedTab);
const pendingTab = requestedTab ?? safeSessionGet(PENDING_TAB_KEY);
if (pendingTab && ALLOWED_TABS.has(pendingTab) && !activateTab(pendingTab)) {
  const root = document.getElementById('root');
  if (root) {
    const observer = new MutationObserver(() => {
      if (!activateTab(pendingTab)) return;
      observer.disconnect();
    });
    observer.observe(root, { childList: true, subtree: true });
  }
}
const launchDock = document.querySelector('.launch-dock');
function syncFriendEntryVisibility(authenticated) {
  const flow = document.querySelector('.stack-lane[data-lane="chat"] .lane-flow');
  if (!(flow instanceof HTMLElement)) return;
  const existing = flow.querySelector('a[data-friend-runtime-entry]');
  if (!authenticated) {
    if (existing) existing.remove();
    return;
  }
  if (existing) return;
  const link = document.createElement('a');
  link.className = 'stage';
  link.dataset.friendRuntimeEntry = 'true';
  link.href = '/control-room/friend.html';
  link.innerHTML = '<small>Reflect</small>Friend';
  flow.prepend(link);
}

function syncLaunchDockVisibility() {
  if (!(launchDock instanceof HTMLDetailsElement)) return;
  const authenticated = document.querySelector('#root .shell') instanceof HTMLElement;
  syncFriendEntryVisibility(authenticated);
  if (!authenticated && launchDock.open) launchDock.open = false;
  launchDock.hidden = !authenticated;
  launchDock.setAttribute('aria-hidden', authenticated ? 'false' : 'true');
}

if (launchDock instanceof HTMLDetailsElement) {
  syncLaunchDockVisibility();
  const root = document.getElementById('root');
  if (root) {
    const authVisibilityObserver = new MutationObserver(syncLaunchDockVisibility);
    authVisibilityObserver.observe(root, { childList: true, subtree: true });
  }
  launchDock.addEventListener('toggle', () => {
    if (launchDock.open && !launchDock.hidden) {
      void refreshConveyorReadiness();
      void refreshFriendIntakeAvailability();
    }
  });
}
installCoworkLane();
installMissionBoard();
installProjectShellUi();
