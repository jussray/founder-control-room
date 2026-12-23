const STYLE_ID = 'fcr-project-shell-styles';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function installStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .project-truth-shell{margin:0 0 1rem;border:1px solid rgba(167,139,250,.4);background:linear-gradient(145deg,rgba(76,29,149,.18),rgba(15,23,42,.92));box-shadow:inset 0 0 36px rgba(59,130,246,.06)}
    .project-truth-shell__head{display:flex;align-items:flex-start;justify-content:space-between;gap:1rem}
    .project-truth-shell__head h3{margin:.15rem 0 .35rem;letter-spacing:.04em}
    .project-truth-shell__eyebrow{margin:0;color:#c4b5fd;font-size:.72rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
    .project-truth-shell__grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.65rem;margin-top:1rem}
    .project-truth-shell__grid>div{display:grid;gap:.25rem;min-height:5.3rem;padding:.75rem;border:1px solid rgba(148,163,184,.2);border-radius:.85rem;background:rgba(2,6,23,.46)}
    .project-truth-shell__grid strong{color:#ddd6fe;font-size:.76rem;letter-spacing:.04em;text-transform:uppercase}
    .project-truth-shell__grid span{color:#cbd5e1;font-size:.82rem;line-height:1.4}
    @media(max-width:720px){.project-truth-shell__grid{grid-template-columns:1fr}.project-truth-shell__head{align-items:center}}
  `;
  document.head.appendChild(style);
}
function selectedProjectSlug(panel) {
  const mono = panel.querySelector('h2 .mono');
  return mono?.textContent?.replace(/[()]/g, '').trim() ?? '';
}
function badgeClass(classification) {
  if (classification === 'VERIFIED') return 'ok';
  if (classification === 'BLOCKED' || classification === 'CONFLICTED') return 'danger';
  return 'warn';
}
function describeRecovery(recovery) {
  if (!recovery) return 'No canonical recovery plan recorded.';
  const modes = Array.isArray(recovery.modesAvailable) && recovery.modesAvailable.length
    ? recovery.modesAvailable.join(' · ')
    : 'no recovery modes recorded';
  return `${recovery.status ?? 'planned'} · ${modes}`;
}
function describeResources(resources) {
  if (!Array.isArray(resources) || resources.length === 0) return 'No canonical resource budget recorded.';
  return resources.map((r) => `${r.type}: ${r.consumed ?? 0}${r.ceiling == null ? '' : ` / ${r.ceiling}`} ${r.unit ?? ''}`.trim()).join(' · ');
}
export async function loadCanonicalState(slug) {
  if (!/^[a-z0-9][a-z0-9-]{0,127}$/.test(slug)) throw new Error('invalid project slug');
  const response = await fetch(`/projects/${encodeURIComponent(slug)}/shell-state`, {
    method: 'GET', credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`shell-state HTTP ${response.status}`);
  const body = await response.json();
  if (body?.contract !== 'fcr/project-shell-state@v1') throw new Error('shell-state contract mismatch');
  if (body.project?.slug !== slug || (body.definition && body.definition.projectSlug !== slug)) throw new Error('project scope mismatch');
  return body;
}
function shellMarkup(canonical, project, definition) {
  const classification = String(canonical?.classification ?? 'unknown').toUpperCase();
  const truth = canonical?.truth;
  const truthText = canonical?.available === false
    ? 'Canonical shell state is unavailable. FCR will not manufacture verification.'
    : truth
      ? `Observed ${truth.observedAt ?? 'at an unknown time'}${truth.expiresAt ? ` · expires ${truth.expiresAt}` : ''}${truth.conflictCount ? ` · ${truth.conflictCount} conflict${truth.conflictCount === 1 ? '' : 's'}` : ''}.`
      : 'No canonical TruthSnapshot has been recorded. Classification remains UNKNOWN.';
  const outcome = canonical?.outcome;
  const outcomeText = outcome
    ? `${outcome.classification ?? 'unknown'} · ${outcome.hasEvidence ? 'evidence recorded' : 'no outcome evidence'}`
    : 'No canonical outcome recorded.';
  const continuity = canonical?.continuity;
  const continuityText = continuity?.present
    ? `${continuity.valid ? 'Valid' : 'Invalid or expired'}${continuity.validUntil ? ` · valid until ${continuity.validUntil}` : ''}. Continuity never renews authority.`
    : 'No continuity record. Authority is not inferred.';
  const nextGate = canonical?.mayClaimVerifiedOutcome
    ? 'Verified canonical outcome evidence recorded; this is not release authority.'
    : 'An exact outcome receipt linking the project, source commit, check and environment is required; current project state alone is not release proof.';
  return `
    <div class="project-truth-shell__head"><div><p class="project-truth-shell__eyebrow">${escapeHtml(project?.name ?? project?.slug ?? 'Project')} · individualized project shell</p><h3>TRUTHMODE / CONFESS</h3></div><span class="badge ${badgeClass(classification)}">${escapeHtml(classification)}</span></div>
    <p class="muted">${escapeHtml(definition?.identity ?? 'Project-specific identity is not registered; no inherited authority is assumed.')}</p>
    <div class="project-truth-shell__grid">
      <div><strong>Intent</strong><span>${escapeHtml(definition?.primaryOutcome ?? 'No canonical project mission registered.')}</span></div>
      <div><strong>Truth</strong><span>${escapeHtml(truthText)}</span></div>
      <div><strong>Continuity</strong><span>${escapeHtml(continuityText)}</span></div>
      <div><strong>Outcome</strong><span>${escapeHtml(outcomeText)}</span></div>
      <div><strong>Resources</strong><span>${escapeHtml(describeResources(canonical?.resources))}</span></div>
      <div><strong>Recovery</strong><span>${escapeHtml(describeRecovery(canonical?.recovery))}</span></div>
      <div><strong>Safety</strong><span>Product authority stays scoped to this project. No release or execution permission is inferred.</span></div>
      <div><strong>Next gate</strong><span>${escapeHtml(nextGate)}</span></div>
    </div>`;
}
async function renderProjectShell(panel, slug) {
  if (!/^[a-z0-9][a-z0-9-]{0,127}$/.test(slug)) return;
  if (panel.querySelector('[data-project-shell]')?.dataset.projectShell === slug) return;
  const shell = document.createElement('section');
  shell.className = 'panel project-truth-shell';
  shell.dataset.projectShell = slug;
  shell.setAttribute('aria-label', slug + ' project truth shell');
  shell.innerHTML = shellMarkup({ classification: 'unknown', reason: 'loading' }, {slug});
  panel.prepend(shell);
  try {
    const state = await loadCanonicalState(slug);
    if (shell.isConnected && selectedProjectSlug(panel) === slug)
      shell.innerHTML = shellMarkup(state.canonical, state.project, state.definition);
  } catch {
    shell.innerHTML = shellMarkup({ available: false, classification: 'unknown', reason: 'canonical_shell_state_unavailable', mayClaimVerifiedOutcome: false }, {slug});
  }
}
function reconcileProjectShell() {
  const panel = document.querySelector('#project-detail');
  if (!(panel instanceof HTMLElement) || panel.style.display === 'none') return;
  const slug = selectedProjectSlug(panel);
  if (slug) void renderProjectShell(panel, slug);
}
export function installProjectShellUi() {
  const root = document.getElementById('root');
  if (!root) return;
  installStyles();
  reconcileProjectShell();
  new MutationObserver(reconcileProjectShell).observe(root, { childList: true, subtree: true });
}
