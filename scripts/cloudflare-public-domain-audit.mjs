import { openSync, fstatSync, readSync, closeSync, constants } from 'node:fs';
import { writeExclusivePrivateJson } from './private-cli-receipt.mjs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const CONTRACT = 'fcr/cloudflare-public-domain-audit@v1';
const FCR = 'foundercontrolroom.org';
const JUSS = 'jussco.company';
// Explicit public doors only. Proposed doors are not active bindings or permission to publish.
const target = (hostname, product, kind) => Object.freeze({ hostname, product, kind });
export const TARGETS = Object.freeze([
  target(`olympus.${FCR}`, 'Olympus', 'proposed'),
  target(`athena.${FCR}`, 'Athena', 'proposed'),
  target(`zeus.${FCR}`, 'Zeus', 'proposed'),
  target(`poseidon.${FCR}`, 'Poseidon', 'proposed'),
  target(`hades.${FCR}`, 'Hades', 'proposed'),
  target(`persephone.${FCR}`, 'Persephone', 'proposed'),
  target(`hermes.${FCR}`, 'Hermes', 'proposed'),
  target(`medusa.${FCR}`, 'Medusa', 'unconfirmed-alias'),
  target(`sarissa.${FCR}`, 'Sarissa', 'unconfirmed-alias'),
  target(`aegis.${FCR}`, 'Aegis', 'unconfirmed-alias'),
  target(`soul.${FCR}`, 'Soul (spelling unconfirmed)', 'unconfirmed-alias'),
  target(`www.olympus.${FCR}`, 'Olympus', 'proposed'),
  ...['aegis', 'sarissa', 'medusa'].flatMap(name => [
    target(`${name}.${JUSS}`, name, 'canonical-comparison'),
    target(`www.${name}.${JUSS}`, name, 'canonical-comparison'),
  ]),
  target(`sol.${JUSS}`, 'SOL', 'canonical-comparison'),
  target(`www.sol.${JUSS}`, 'SOL', 'canonical-comparison'),
  target(`sol.${FCR}`, 'SOL', 'canonical-comparison'),
  target(`www.sol.${FCR}`, 'SOL', 'canonical-comparison'),
]);
const byHost = new Map(TARGETS.map(row => [row.hostname, row]));
const SHA = /^[a-f0-9]{40}$/;
const ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
// Exact independently observed public targets. A different known public service
// is still a mismatch; a proposed host is not a verified binding.
const EXPECTED_BINDINGS = new Map([
  [`aegis.${JUSS}`, ['aegis-public', 'worker']],
  [`www.aegis.${JUSS}`, ['aegis-public', 'worker']],
  [`sarissa.${JUSS}`, ['sarissa', 'pages']],
  [`www.sarissa.${JUSS}`, ['sarissa', 'pages']],
  [`medusa.${JUSS}`, ['jussco-canonical-aliases', 'worker']],
  [`www.medusa.${JUSS}`, ['medusa-public-review', 'worker']],
  [`sol.${JUSS}`, ['sol-jussco-site', 'worker']],
  [`www.sol.${JUSS}`, ['sol-www-redirect', 'worker']],
  [`sol.${FCR}`, ['solcontinuity-public-site', 'worker-route-and-pages']],
  [`www.sol.${FCR}`, ['solcontinuity-public-site', 'worker']],
]);
const PUBLIC_PROVIDER_TARGETS = new Set(['olympus-public', ...Array.from(EXPECTED_BINDINGS.values(), pair => pair[0])]);
const MAX_FILE = 64 * 1024;
const MAX_AGE = 60 * 60 * 1000;

export function normalizeTarget(value) {
  if (typeof value !== 'string' || value.length > 512) throw Error('INVALID_PUBLIC_TARGET');
  let input = value.trim();
  const mark = /^\[([^\]\r\n]+)\]\(([^()\s]+)\)$/.exec(input);
  if (mark) {
    // Markdown labels cannot silently point at a different host.
    if (normalizeTarget(mark[1]) !== normalizeTarget(mark[2])) throw Error('MISMATCHED_PUBLIC_LABEL');
    return normalizeTarget(mark[2]);
  }
  // Do not let URL parsing canonicalize credentials, ports, escaped names, dot segments,
  // IPv4 shorthands, or relative paths into our allowed hostnames.
  const match = /^(?:https:\/\/)?([A-Za-z0-9.-]+)\/?$/.exec(input);
  if (!match) throw Error('INVALID_PUBLIC_TARGET');
  const host = match[1].toLowerCase().replace(/\.$/, '');
  if (!byHost.has(host)) throw Error('PUBLIC_TARGET_NOT_ALLOWLISTED');
  return host;
}

export function selectTargets(values) {
  if (!Array.isArray(values) || values.length > TARGETS.length) throw Error('INVALID_PUBLIC_TARGET_LIST');
  if (!values.length) return TARGETS;
  const hosts = values.map(normalizeTarget);
  if (new Set(hosts).size !== hosts.length) throw Error('DUPLICATE_PUBLIC_TARGET');
  return hosts.map(host => byHost.get(host));
}

function validateDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) return null;
  const result = new Date(value);
  const canonical = value.replace(/(?:\.(\d{1,3}))?Z$/, (_, fraction) => '.' + (fraction ?? '').padEnd(3, '0') + 'Z');
  return Number.isFinite(+result) && result.toISOString() === canonical ? result : null;
}

// An independently collected, sanitized inventory is input evidence, not a signature.
// A local file asserting native evidence never confers authority or proves its provenance.
export function validateInventory(input, now = new Date()) {
  if (!(now instanceof Date) || !Number.isFinite(+now)) throw Error('INVALID_OBSERVATION_TIME');
  if (input === null || input === undefined) return { state: 'missing', rows: new Map() };
  const time = validateDate(input?.observedAt);
  if (input.schema !== 'fcr/public-domain-provider-observation@v1' || !time || +time > +now ||
      input.scope !== 'public-hostnames-only' || !Array.isArray(input.rows) || input.rows.length > TARGETS.length) {
    throw Error('INVALID_PROVIDER_INVENTORY');
  }
  const rows = new Map();
  for (const row of input.rows) {
    if (!row || typeof row !== 'object' || !byHost.has(row.hostname) || rows.has(row.hostname) ||
        !['bound', 'unbound', 'unknown'].includes(row.binding) ||
        !['complete', 'incomplete'].includes(row.coverage) ||
        !['worker', 'pages', 'worker-route-and-pages', 'none'].includes(row.surface) ||
        !['none', 'provider-native', 'unknown'].includes(row.sourceEvidence) ||
        !['ancestor', 'different', 'unknown'].includes(row.ancestry) ||
        ![row.mainSha, row.deployedSha].every(value => value === null || (typeof value === 'string' && SHA.test(value))) ||
        !(row.target === null || PUBLIC_PROVIDER_TARGETS.has(row.target)) ||
        !(row.activeId === null || (typeof row.activeId === 'string' && ID.test(row.activeId)))) {
      throw Error('INVALID_PROVIDER_ROW');
    }
    if (row.binding === 'unbound' && (row.coverage !== 'complete' || row.surface !== 'none' ||
       row.target !== null || row.activeId !== null || row.deployedSha !== null || row.sourceEvidence === 'provider-native')) throw Error('INVALID_UNBOUND_EVIDENCE');
    if (row.binding === 'bound' && (row.surface === 'none' || !row.target)) throw Error('INVALID_BOUND_EVIDENCE');
    if (row.sourceEvidence === 'provider-native' && (row.binding !== 'bound' || row.surface === 'worker-route-and-pages' || !row.activeId || !row.mainSha || !row.deployedSha)) throw Error('INVALID_SOURCE_EVIDENCE');
    if (row.ancestry !== 'unknown' && (row.sourceEvidence !== 'provider-native' || row.mainSha === row.deployedSha)) throw Error('INVALID_ANCESTRY_EVIDENCE');
    // Keep only a minimal schema; never copy arbitrary keys from an external receipt.
    rows.set(row.hostname, {binding: row.binding, coverage: row.coverage, surface: row.surface, target: row.target,
      activeId: row.activeId, mainSha: row.mainSha, deployedSha: row.deployedSha, sourceEvidence: row.sourceEvidence, ancestry: row.ancestry});
  }
  const ageMs = +now - +time;
  return { state: ageMs <= MAX_AGE ? 'recent-supplied' : 'historical-supplied', observedAt: time.toISOString(), rows };
}

export function describeResponse(response, expectedUrl) {
  const status = response?.status;
  // Browser no-cors, opaque redirects, image events and network failures do not
  // expose an HTTP response. Never upgrade them to guessed status or TLS proof.
  if (!Number.isSafeInteger(status) || status < 100 || status > 599 ||
      ['opaque', 'opaqueredirect', 'error'].includes(response?.type) ||
      typeof response?.headers?.get !== 'function' || typeof response?.url !== 'string' ||
      response.url.length === 0) {
    return { status: null, transport: 'TRANSPORT_UNVERIFIED', bodyBytesRead: 0 };
  }
  const headers = response.headers;
  const mitigation = headers.get('cf-mitigated');
  const location = headers.get('location');
  const mime = (headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();
  let redirect = 'absent';
  if (location !== null) {
    try {
      const u = new URL(location, expectedUrl);
      redirect = u.protocol !== 'https:' ? 'other_scheme' :
        u.hostname.endsWith('.cloudflareaccess.com') ? 'access_login_host' :
        u.origin === new URL(expectedUrl).origin ? 'same_origin' : 'other_origin';
    } catch { redirect = 'invalid'; }
  }
  const finalUrlMatched = response.url === expectedUrl;
  let transport = 'HTTP_OTHER';
  if (mitigation === 'challenge') transport = 'EDGE_CHALLENGE';
  else if (status === 401 || status === 403) transport = 'ACCESS_DENIAL';
  else if (status >= 300 && status < 400) transport = 'REDIRECT_NOT_FOLLOWED';
  else if (!finalUrlMatched) transport = 'UNEXPECTED_FINAL_URL';
  else if (status === 200) transport = 'HTTP_200_UNVERIFIED_IDENTITY';
  else if (status === 503) transport = 'HTTP_503_UNCLASSIFIED_CAUSE';
  return { status, transport, redirect, finalUrlMatched,
    contentFamily: mime === 'text/html' ? 'html' : mime === 'application/json' ? 'json' : mime === 'text/plain' ? 'plain' : mime ? 'other' : 'absent',
    edgeMitigation: mitigation === null ? 'absent' : mitigation === 'challenge' ? 'challenge' : 'other',
    bodyBytesRead: 0 };
}

export async function probePublicHost(host, fetcher = globalThis.fetch, { timeoutMs = 10000 } = {}) {
  const url = `https://${normalizeTarget(host)}/`;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 12000) throw Error('INVALID_TIMEOUT');
  try {
    const response = await fetcher(url, { method: 'GET', redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(timeoutMs) });
    const observed = describeResponse(response, url);
    // Dispose without reading content; cleanup errors cannot erase status.
    try { void response.body?.cancel().catch(() => {}); } catch { /* deliberately redacted */ }
    return observed;
  } catch {
    // No raw error text, request ID, cookies, response body or header values.
    return { status: null, transport: 'TRANSPORT_UNVERIFIED', bodyBytesRead: 0 };
  }
}

export function classify(row, http, inventory) {
  const evidence = inventory.rows.get(row.hostname);
  // Historical or incomplete readback cannot prove current absence or attribution.
  const recent = inventory.state === 'recent-supplied';
  const complete = evidence?.coverage === 'complete';
  const reportedBinding = recent && complete ? evidence.binding : 'unknown';
  const expectedBinding = EXPECTED_BINDINGS.get(row.hostname);
  const verifiedTargetMatch = reportedBinding === 'bound' && Boolean(expectedBinding) &&
    evidence.target === expectedBinding[0] && evidence.surface === expectedBinding[1];
  const binding = reportedBinding === 'bound' && !verifiedTargetMatch ? 'mismatch' : reportedBinding;
  let source = 'UNVERIFIED';
  if (binding === 'bound' && evidence.sourceEvidence === 'provider-native') {
    if (evidence.mainSha === evidence.deployedSha) source = 'REPORTED_EXACT_PROVIDER_SOURCE';
    else if (evidence.ancestry === 'ancestor') source = 'REPORTED_STALE_ANCESTOR';
    else source = 'REPORTED_DIFFERENT_SOURCE';
  }
  let nextGate = 'Refresh complete native binding and deployment inventory';
  if (binding === 'unbound') nextGate = row.kind === 'proposed'
    ? 'Confirm approved public artifact and independently reviewed protected release before separately approved binding'
    : 'Confirm product spelling/canonical ownership and whether an alias is intended; preserve existing doors';
  else if (binding === 'mismatch') nextGate = 'Reconcile observed public target and expected surface through independent native ownership and source review; do not repoint';
  else if (binding === 'bound') {
    if (source === 'REPORTED_STALE_ANCESTOR' || source === 'REPORTED_DIFFERENT_SOURCE') nextGate = 'Reconcile exact active artifact through existing review and protected release; do not repoint';
    else if (source === 'UNVERIFIED') nextGate = 'Obtain native active-version-to-source evidence before any release action';
    else nextGate = 'Independently verify canonical product experience, approved art and real controls';
  }
  if (http.transport === 'EDGE_CHALLENGE' || http.transport === 'ACCESS_DENIAL') nextGate += '; resolve exact proof access separately without weakening controls';
  if (http.transport === 'REDIRECT_NOT_FOLLOWED') nextGate += '; verify intended canonical redirect separately';
  return { hostname: row.hostname, product: row.product, intended: row.kind,
    http, binding, source, evidence: evidence ?? null, observationState: inventory.state,
    tlsCertificateVerified: false, runtimeIdentityVerified: false, userJourneyVerified: false, nextGate };
}

export async function auditPublicDomains({ values = [], suppliedInventory, fetcher = globalThis.fetch, now = new Date() } = {}) {
  const targets = selectTargets(values);
  const inventory = validateInventory(suppliedInventory, now);
  const results = [];
  // Bound concurrency; no retries, auth, redirects or path probing.
  for (let offset = 0; offset < targets.length; offset += 4) {
    results.push(...await Promise.all(targets.slice(offset, offset + 4).map(async row =>
      classify(row, await probePublicHost(row.hostname, fetcher), inventory))));
  }
  const receipt = { contract: CONTRACT, observedAt: now.toISOString(), evidenceInputState: inventory.state,
    inventoryObservedAt: inventory.observedAt ?? null, inputCount: targets.length, results,
    providerEvidenceIndependentlyVerifiedByScript: false, deploymentAuthorized: false,
    providerMutationAuthorized: false, runtimeVerified: false };
  return { ...receipt, receiptSha256: createHash('sha256').update(JSON.stringify(receipt)).digest('hex') };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    if (args[0] !== '--output' || !args[1] || args[1].startsWith('--')) throw Error('OUTPUT_REQUIRED');
    const output = args[1];
    args.splice(0, 2);
    let suppliedInventory;
    if (args[0] === '--inventory') {
      const file = args[1];
      if (!file) throw Error('MISSING_INVENTORY');
      const fd = openSync(file, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
      try {
        const stat = fstatSync(fd);
        if (!stat.isFile() || stat.size > MAX_FILE) throw Error('INVENTORY_TOO_LARGE_OR_NOT_FILE');
        const bytes = Buffer.alloc(MAX_FILE + 1);
        let count = 0;
        while (count < bytes.length) {
          const n = readSync(fd, bytes, count, bytes.length - count, null);
          if (!n) break;
          count += n;
        }
        if (count > MAX_FILE) throw Error('INVENTORY_TOO_LARGE');
        suppliedInventory = JSON.parse(bytes.subarray(0, count).toString('utf8'));
      } finally { closeSync(fd); }
      args.splice(0, 2);
    }
    writeExclusivePrivateJson(output, await auditPublicDomains({ values: args, suppliedInventory }));
    console.log('PUBLIC_DOMAIN_AUDIT_RECEIPT_WRITTEN');
  } catch { console.error('PUBLIC_DOMAIN_AUDIT_INPUT_OR_EXECUTION_INVALID'); process.exitCode = 1; }
}
