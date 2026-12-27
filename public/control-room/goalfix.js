const ATTEMPTS_KEY_PREFIX = 'fcr_goalfix_attempts_v1';
const MAX_ATTEMPTS_PER_SIGNATURE = 3;
const MAX_ATTEMPTS = 60;
const ATTEMPT_PRIORITY = Object.freeze({ passed: 1, incomplete: 2, blocked: 3, failed: 3 });
const form = document.getElementById('goalfix-form');
const result = document.getElementById('goalfix-result');
const message = document.getElementById('goalfix-message');
const submit = document.getElementById('goalfix-submit');
const IDLE_SUBMIT_LABEL = 'Confess reality';
const BUSY_SUBMIT_LABEL = 'Classifying reality…';
// Only this open page retains the last bounded failure reference. No storage or
// polling, and the server independently verifies scope, identity and age.
let lastRecovery = null;

function lines(value) {
  return String(value ?? '').split('\n').map((item) => item.trim()).filter(Boolean);
}

function normalizeSignalName(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function fingerprint(value) {
  let hash = 2166136261;
  const text = String(value ?? '');
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function normalizedVerificationNames(values) {
  return [...new Set((values ?? []).map(normalizeSignalName).filter(Boolean))].sort();
}

function attemptScopeId({ desiredOutcome, suspectedFailureArea, firstFilesOrLogs, expectedVerificationNames }) {
  return fingerprint([
    String(desiredOutcome ?? '').trim(),
    String(suspectedFailureArea ?? '').trim(),
    ...(firstFilesOrLogs ?? []),
    ...normalizedVerificationNames(expectedVerificationNames),
  ].join('\u241f'));
}

function attemptStorageKey(projectSlug, targetRef, scopeId) {
  const project = String(projectSlug ?? '').trim().toLowerCase();
  const target = String(targetRef ?? '').trim() || 'main';
  return `${ATTEMPTS_KEY_PREFIX}:${project}:${target}:${scopeId}`;
}

function sanitizeAttempt(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const approach = typeof value.approach === 'string' ? value.approach.trim().slice(0, 500) : '';
  const failureSignature = typeof value.failureSignature === 'string' ? value.failureSignature.trim().slice(0, 500) : undefined;
  const verificationName = typeof value.verificationName === 'string' ? value.verificationName.trim().slice(0, 200) : undefined;
  const commitSha = typeof value.commitSha === 'string' && /^[a-f0-9]{40}$/i.test(value.commitSha.trim())
    ? value.commitSha.trim().toLowerCase()
    : undefined;
  const resultValue = value.result;
  const attemptResult = resultValue === 'passed' || resultValue === 'failed' || resultValue === 'blocked' || resultValue === 'incomplete'
    ? resultValue
    : null;
  const filesTouched = Array.isArray(value.filesTouched)
    ? value.filesTouched
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim().slice(0, 300))
      .filter(Boolean)
      .slice(0, 20)
    : [];
  if (!approach || !attemptResult) return null;
  return { approach, failureSignature, filesTouched, verificationName, commitSha, result: attemptResult };
}

function attemptSignature(attempt) {
  if (attempt.failureSignature) return attempt.failureSignature;
  const verificationName = normalizeSignalName(attempt.verificationName);
  if (verificationName) return `verification:${verificationName}`;
  return `approach:${attempt.approach}`;
}

function boundAttempts(attempts) {
  const sanitized = attempts.map(sanitizeAttempt).filter(Boolean);
  const signatureCounts = new Map();
  const reversed = [];
  for (let index = sanitized.length - 1; index >= 0; index -= 1) {
    const attempt = sanitized[index];
    const signature = attemptSignature(attempt);
    const count = signatureCounts.get(signature) ?? 0;
    if (count >= MAX_ATTEMPTS_PER_SIGNATURE) continue;
    signatureCounts.set(signature, count + 1);
    reversed.push(attempt);
  }
  return reversed.reverse().slice(-MAX_ATTEMPTS);
}

function loadAttempts(projectSlug, targetRef, scopeId) {
  try {
    const raw = sessionStorage.getItem(attemptStorageKey(projectSlug, targetRef, scopeId));
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return boundAttempts(parsed);
  } catch {
    return [];
  }
}

function saveAttempts(projectSlug, targetRef, scopeId, attempts) {
  sessionStorage.setItem(attemptStorageKey(projectSlug, targetRef, scopeId), JSON.stringify(boundAttempts(attempts)));
}

function attemptFromProofLine(value) {
  const line = String(value ?? '').trim();
  const match = line.match(/^(.+): (passed|failed|cancelled|queued|running|skipped|unknown) at ([a-f0-9]{40})$/i);
  if (!match) return null;
  const verificationName = match[1].trim().slice(0, 200);
  const status = match[2].toLowerCase();
  const commitSha = match[3].toLowerCase();
  return sanitizeAttempt({
    approach: `Inspect ${verificationName} at ${commitSha}`,
    failureSignature: `verification:${normalizeSignalName(verificationName)}`,
    filesTouched: [],
    verificationName,
    commitSha,
    result: status === 'passed' ? 'passed' : status === 'failed' || status === 'cancelled' ? 'failed' : 'incomplete',
  });
}

function collapseInspectionAttempts(attempts) {
  const byCheckAndCommit = new Map();
  for (const attempt of attempts) {
    const key = `${normalizeSignalName(attempt.verificationName)}:${attempt.commitSha ?? ''}`;
    const current = byCheckAndCommit.get(key);
    if (!current || ATTEMPT_PRIORITY[attempt.result] > ATTEMPT_PRIORITY[current.result]) {
      byCheckAndCommit.set(key, attempt);
    }
  }
  return [...byCheckAndCommit.values()];
}

function recordVerificationAttempts(report, projectSlug, targetRef, scopeId, expectedVerificationNames) {
  const requiredNames = new Set(expectedVerificationNames.map(normalizeSignalName));
  const nextAttempts = collapseInspectionAttempts((report?.proof ?? [])
    .map(attemptFromProofLine)
    .filter((attempt) => attempt && requiredNames.has(normalizeSignalName(attempt.verificationName))));
  if (nextAttempts.length === 0) return;
  saveAttempts(projectSlug, targetRef, scopeId, [
    ...loadAttempts(projectSlug, targetRef, scopeId),
    ...nextAttempts,
  ]);
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = String(text);
  if (className) element.className = className;
  return element;
}

function list(items) {
  const ul = node('ul');
  for (const item of items ?? []) ul.appendChild(node('li', item));
  if (!ul.children.length) ul.appendChild(node('li', 'None recorded.'));
  return ul;
}

function section(title, items) {
  const wrap = node('section', undefined, 'goalfix-section');
  wrap.appendChild(node('h3', title));
  wrap.appendChild(list(items));
  return wrap;
}

function decisionPlaneLine(label, plane) {
  const basis = Array.isArray(plane?.basis) && plane.basis.length ? ` · ${plane.basis.join(' ')}` : '';
  return `${label}: ${plane?.state ?? 'UNKNOWN'}${basis}`;
}

function renderDecisionKernel(kernel) {
  if (!kernel) return;
  result.appendChild(section('STRATEGY / CRUX', [
    `Diagnosis (${kernel.strategy?.evidenceState ?? 'UNKNOWN'}): ${kernel.strategy?.diagnosis ?? 'Unknown.'}`,
    `Guiding policy: ${kernel.strategy?.guidingPolicy ?? 'Unknown.'}`,
    `Coherent action: ${kernel.strategy?.coherentAction ?? 'Unknown.'}`,
  ]));
  result.appendChild(section('CUSTOMER TRUTH', [
    decisionPlaneLine('Behavior', kernel.customerTruth?.behavior),
    decisionPlaneLine('Commitment / advancement', kernel.customerTruth?.commitment),
    kernel.customerTruth?.rule ?? 'Customer evidence rule unavailable.',
  ]));
  result.appendChild(section('PRODUCT RISK', [
    decisionPlaneLine('Value', kernel.productRisk?.value),
    decisionPlaneLine('Usability', kernel.productRisk?.usability),
    decisionPlaneLine('Feasibility', kernel.productRisk?.feasibility),
    decisionPlaneLine('Viability', kernel.productRisk?.viability),
    kernel.productRisk?.rule ?? 'Product evidence rule unavailable.',
  ]));
  result.appendChild(section('FINANCIAL TRUTH', [
    decisionPlaneLine('Revenue', kernel.financialTruth?.revenue),
    decisionPlaneLine('Profit', kernel.financialTruth?.profit),
    decisionPlaneLine('Cash', kernel.financialTruth?.cash),
    kernel.financialTruth?.rule ?? 'Financial evidence rule unavailable.',
  ]));
  result.appendChild(section('LEVERAGE', [
    decisionPlaneLine('Founder effort', kernel.leverage?.founderEffort),
    decisionPlaneLine('Reusable capability', kernel.leverage?.reusableCapability),
    kernel.leverage?.rule ?? 'Leverage evidence rule unavailable.',
  ]));
  result.appendChild(section('DECISION GAPS', kernel.gaps));
}

function renderIncidentTriage(report) {
  const triage=report?.incidentTriage;
  const messages={
    not_registered:'This project has no registered triage consumer.',
    registry_mismatch:'Registered triage project identity could not be confirmed.',
    not_found_or_denied:'Manifest unavailable: missing or access denied.',
    read_unavailable:'The registered manifest read was unavailable.',
    invalid_manifest:'The returned manifest did not match the reviewed contract.',
  };
  const sectionNode=node('section',undefined,'goalfix-section');
  sectionNode.appendChild(node('h3','INCIDENT TRIAGE · READ-ONLY PREVIEW'));
  sectionNode.appendChild(node('p','No switch state, retry, execution, or release is confirmed here. Only an authenticated founder can approve a kill-switch request.','goalfix-muted'));
  const validId=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9.-]{0,119}$/.test(value);
  const safePreview=triage?.status==='preview'&&triage.schemaVersion==='fcr.incident-triage/v2'&&
    typeof report.target?.commitSha==='string'&&triage.headSha===report.target.commitSha&&
    triage.manifestSourceVerified===false&&triage.executionAllowed===false&&triage.mutationAuthorized===false&&
    triage.retryAuthorized===false&&triage.killSwitchAuthorized===false&&triage.founderApprovalGranted===false&&
    Array.isArray(triage.checks)&&triage.checks.length>0&&triage.checks.length<=64&&
    triage.checks.every(row=>validId(row?.checkId)&&['P0','P1','P2'].includes(row.priority)&&
      ['runtime','evaluation','provider','source'].includes(row.evidenceKind)&&row.lastResult==='UNKNOWN'&&
      ['kill-switch','alert','auto-retry'].includes(row.declaredFailAction)&&
      Array.isArray(row.blockedBy)&&row.blockedBy.length<=64&&row.blockedBy.every(validId)&&
      Array.isArray(row.blastRadius)&&row.blastRadius.length<=64&&row.blastRadius.every(validId));
  if(!safePreview){
    const detail=triage?.status&&Object.hasOwn(messages,triage.status)?messages[triage.status]:'No bounded exact-head triage preview is available.';
    sectionNode.appendChild(node('p',detail+' All incident evidence remains UNKNOWN.'));
    result.appendChild(sectionNode);return;
  }
  sectionNode.appendChild(node('p','Fixed manifest read requested at the inspected head. Manifest source and all runtime/evaluation/provider checks remain UNKNOWN.'));
  const actions={'kill-switch':'founder-only kill-switch request','alert':'alert proposal','auto-retry':'retry proposal'};
  for(const row of triage.checks){
    const entry=node('div');
    entry.appendChild(node('h4',row.checkId+' · '+row.priority+' · UNKNOWN'));
    entry.appendChild(node('p','Evidence: '+row.evidenceKind+' · declared intent: '+actions[row.declaredFailAction]+'. Not executed.'));
    if(row.blockedBy.length)entry.appendChild(node('p','Awaiting upstream evidence: '+row.blockedBy.join(', ')));
    if(row.blastRadius.length)entry.appendChild(node('p','Dependent preparation affected: '+row.blastRadius.join(', ')));
    sectionNode.appendChild(entry);
  }
  result.appendChild(sectionNode);
}

function renderReport(report) {
  result.replaceChildren();
  const header = node('div');
  header.appendChild(node('div', 'TruthMode · Fix report', 'goalfix-kicker'));
  header.appendChild(node('h2', report.project?.name ?? report.project?.slug ?? 'Project'));
  const status = node('span', String(report.readiness ?? 'unknown').replaceAll('_', ' '), 'goalfix-status');
  status.dataset.state = report.readiness ?? 'unknown';
  header.appendChild(status);
  header.appendChild(node('p', `${report.target?.name ?? 'ref'} · ${report.target?.commitSha ?? 'unknown SHA'}`, 'goalfix-muted'));
  result.appendChild(header);

  const authority = node('div', undefined, 'goalfix-authority');
  const authorityLevel = node('div');
  authorityLevel.appendChild(node('strong', 'Authority'));
  authorityLevel.appendChild(node('div', `${report.authority?.level ?? 'unknown'} · ${report.authority?.mode ?? 'unknown'}`, 'goalfix-muted'));
  const routing = node('div');
  routing.appendChild(node('strong', 'Routing'));
  routing.appendChild(node('div', `${report.routing?.skill ?? 'unknown'} · ${report.routing?.connectorAction ?? 'unknown'}`, 'goalfix-muted'));
  authority.append(authorityLevel, routing);
  result.appendChild(authority);

  renderIncidentTriage(report);
  renderDecisionKernel(report.decisionKernel);
  result.appendChild(section('REALITY', report.reality));
  result.appendChild(section('FIX', report.fix));
  result.appendChild(section('PROOF', report.proof));
  result.appendChild(section('RISK', report.risk));
  result.appendChild(section('ROLLBACK', report.rollback));

  const evidence = node('section', undefined, 'goalfix-section');
  evidence.appendChild(node('h3', 'TruthMode evidence classification'));
  for (const key of ['verified', 'inferred', 'unknown', 'blocked']) {
    evidence.appendChild(node('h4', key.toUpperCase()));
    evidence.appendChild(list(report.evidence?.[key]));
  }
  result.appendChild(evidence);

  const next = node('section', undefined, 'goalfix-section');
  next.appendChild(node('h3', 'NEXT GATE'));
  next.appendChild(node('p', report.nextGate ?? 'No next gate returned.'));
  result.appendChild(next);
}

function recoveryMethodSummary(discovery) {
  if (discovery?.contract !== 'fcr/goalfix-read-capability@v1') return null;
  return `Registered provider: ${discovery.provider}; ref method: ${discovery.getRef} (${discovery.refRead}); check method: ${discovery.listVerificationSignals} (${discovery.checksRead}). Presence does not prove permissions or runtime authority.`;
}
function renderRecovery(body) {
  renderError(typeof body?.error === 'string' ? body.error : 'Inspection recovery required.');
  const recovery=body?.recovery;
  if(recovery?.status!=='recovery_required')return;
  result.replaceChildren();
  const sectionNode=node('section',undefined,'goalfix-section');
  sectionNode.appendChild(node('h3','RECOVERY · NEXT GATE'));
  sectionNode.appendChild(node('p',recovery.corrective_action??'Re-observe authorized evidence.'));
  sectionNode.appendChild(node('p',`Next gate: ${recovery.next_gate??'unknown'}`));
  if(recovery.evidence_ref)sectionNode.appendChild(node('p',`Evidence reference: ${recovery.evidence_ref}`));
  if(recovery.repeat_notification===true)sectionNode.appendChild(node('p',`Same reported blocker after a fresh read. Prior mutable history: ${recovery.prior_failure_observed_at??'unknown'}; current failure has its own receipt.`));
  const summary=recoveryMethodSummary(body.capabilityDiscovery);
  if(summary)sectionNode.appendChild(node('p',summary));
  result.appendChild(sectionNode);
}

function renderError(text) {
  message.replaceChildren(node('span', text, 'goalfix-error'));
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if(submit.disabled)return;
  message.replaceChildren();
  result.replaceChildren(); // Prior display is historical until this inspection completes.
  const values = Object.fromEntries(new FormData(form).entries());
  const expectedVerificationNames = lines(values.expectedVerificationNames);
  if (expectedVerificationNames.length === 0) {
    renderError('Name at least one required exact-head check before inspecting.');
    return;
  }
  if (values.intentConfirmed !== 'on') {
    renderError('Confirm the exact founder outcome before inspecting.');
    return;
  }

  const projectSlug = String(values.projectSlug ?? '').trim();
  const targetRef = String(values.targetRef ?? '').trim();
  const desiredOutcome = String(values.desiredOutcome ?? '').trim();
  const suspectedFailureArea = String(values.suspectedFailureArea ?? '').trim();
  const firstFilesOrLogs = lines(values.firstFilesOrLogs);
  const scopeId = attemptScopeId({
    desiredOutcome,
    suspectedFailureArea,
    firstFilesOrLogs,
    expectedVerificationNames,
  });
  const prior=lastRecovery?.projectSlug===projectSlug&&lastRecovery?.targetRef===targetRef&&lastRecovery?.scopeId===scopeId?lastRecovery.evidenceRef:null;
  const payload = {
    projectSlug,
    targetRef,
    desiredOutcome,
    resolvedIntent: desiredOutcome,
    reason: String(values.reason ?? '').trim() || undefined,
    suspectedFailureArea: suspectedFailureArea || undefined,
    constraints: lines(values.constraints),
    firstFilesOrLogs,
    expectedVerificationNames,
    stopCondition: String(values.stopCondition ?? '').trim() || undefined,
    attempts: loadAttempts(projectSlug, targetRef, scopeId),
    ...(prior?{recoveryEvidenceRef:prior}:{}),
  };

  submit.disabled = true;
  submit.textContent = BUSY_SUBMIT_LABEL;
  try {
    const response = await fetch('/goalfix/inspect', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await response.json().catch(() => null);
    if (response.status === 401) { sessionStorage.removeItem(attemptStorageKey(projectSlug, targetRef, scopeId)); lastRecovery=null; result.replaceChildren(); }
    if (!response.ok) {
      if(body?.recovery?.status==='recovery_required'){
        const r=body.recovery;
        if(r.stage==='list_verification_signals'&&typeof r.evidence_ref==='string'&&/^[a-f0-9-]{36}$/i.test(r.evidence_ref)&&typeof r.head_sha==='string'&&/^[a-f0-9]{40}$/i.test(r.head_sha)){
          lastRecovery={projectSlug,targetRef,scopeId,evidenceRef:r.evidence_ref};
        }else lastRecovery=null;
        renderRecovery(body);return;
      }
      throw new Error(body?.error ?? `Inspection failed (${response.status})`);
    }
    lastRecovery=null;
    recordVerificationAttempts(body, projectSlug, targetRef, scopeId, expectedVerificationNames);
    renderReport(body);
    const summary = recoveryMethodSummary(body.capabilityDiscovery);
    if(summary)result.appendChild(node('p',summary,'goalfix-muted'));
  } catch (error) {
    renderError(error instanceof Error ? error.message : String(error));
  } finally {
    submit.disabled = false;
    submit.textContent = IDLE_SUBMIT_LABEL;
  }
});
