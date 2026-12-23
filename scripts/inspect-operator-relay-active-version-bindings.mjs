// Name-only operator capability observation. This is separate from global
// required-secret checks and Gate 0; binding names never prove provider access.
import { closeSync, lstatSync, openSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { selectActiveVersionId } from './worker-deployment-version-tag.mjs';

const CONTRACT = 'fcr/operator-relay-active-version-bindings@v1';
const MAX_BYTES = 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA = /^[0-9a-f]{40}$/;

const names = Object.freeze({
  claude: ['ANTHROPIC_API_KEY', 'FCR_RELAY_ANTHROPIC_MODEL'],
  muse: ['MODEL_API_KEY', 'FCR_RELAY_MUSE_MODEL'],
  operatorMap: 'FCR_REMOTE_MCP_OPERATOR_CLIENT_MAP',
});

function result(status, classification, extra = {}) {
  return {
    contract: CONTRACT,
    observedAt: new Date().toISOString(),
    status,
    classification,
    activeDeploymentId: null,
    activeVersionId: null,
    exactSourceTagMatched: null,
    claude: { credentialPresent: null, modelPresent: null, operatorMapPresent: null, allNamesPresent: null },
    muse: { credentialPresent: null, modelPresent: null, operatorMapPresent: null, allNamesPresent: null },
    providerValuesRetained: false,
    undeclaredBindingNamesRetained: false,
    providerLiveProven: false,
    canAuthorizeProviderMutation: false,
    ...extra,
  };
}

function activeDeployment(deployments) {
  const versionId = selectActiveVersionId(deployments);
  const sorted = [...deployments].sort((a, b) => Date.parse(b.created_on) - Date.parse(a.created_on));
  if (sorted.length > 1 && Date.parse(sorted[0].created_on) === Date.parse(sorted[1].created_on)) {
    throw new Error('AMBIGUOUS_ACTIVE_DEPLOYMENT');
  }
  const deploymentId = sorted[0].id;
  if (!UUID.test(deploymentId ?? '') || !UUID.test(versionId)) {
    throw new Error('ACTIVE_DEPLOYMENT_ID_INVALID');
  }
  return { deploymentId, versionId };
}

async function getResult(fetchImpl, url, apiToken) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiToken}`, Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error('PROVIDER_READ_FAILED');
  }
  if (!response.ok) {
    try { await response.body?.cancel(); } catch {}
    throw new Error('PROVIDER_HTTP_FAILURE');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('PROVIDER_RESPONSE_MISSING');
  let bytes = 0;
  const decoder = new TextDecoder();
  let text = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) {
        try { await reader.cancel(); } catch {}
        throw new Error('PROVIDER_RESPONSE_TOO_LARGE');
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  let body;
  try { body = JSON.parse(text); } catch { throw new Error('PROVIDER_RESPONSE_INVALID'); }
  if (body?.success !== true || !body.result || typeof body.result !== 'object') {
    throw new Error('PROVIDER_ENVELOPE_INVALID');
  }
  return body.result;
}

export async function observeActiveOperatorRelayBindingNames({
  accountId, workerName, apiToken, expectedSha, fetchImpl = fetch,
}) {
  if (!accountId || !workerName || !apiToken || !SHA.test(expectedSha ?? '')) {
    return result('BLOCKED', 'configuration-unavailable');
  }
  const root = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(workerName)}`;
  const deploymentUrl = `${root}/deployments?page=1&per_page=20`;
  let before;
  try {
    before = activeDeployment((await getResult(fetchImpl, deploymentUrl, apiToken)).deployments);
  } catch {
    return result('BLOCKED', 'active-deployment-unverified');
  }
  let version;
  try {
    version = await getResult(fetchImpl, `${root}/versions/${before.versionId}`, apiToken);
  } catch {
    return result('BLOCKED', 'active-version-unverified');
  }
  const bindings = version.resources?.bindings;
  if (version.id !== before.versionId || !Array.isArray(bindings) || bindings.length === 0 ||
      bindings.some((binding) => !binding || typeof binding.name !== 'string' || binding.name.length === 0) ||
      new Set(bindings.map((binding) => binding.name)).size !== bindings.length) {
    return result('BLOCKED', 'version-binding-metadata-unverified');
  }
  let after;
  try {
    after = activeDeployment((await getResult(fetchImpl, deploymentUrl, apiToken)).deployments);
  } catch {
    return result('BLOCKED', 'active-deployment-recheck-unverified');
  }
  if (before.deploymentId !== after.deploymentId || before.versionId !== after.versionId) {
    return result('BLOCKED', 'active-deployment-changed');
  }
  const providerNames = new Set(bindings.map((binding) => binding.name));
  const operatorMapPresent = providerNames.has(names.operatorMap);
  const peer = ([credentialName, modelName]) => {
    const credentialPresent = providerNames.has(credentialName);
    const modelPresent = providerNames.has(modelName);
    return { credentialPresent, modelPresent, operatorMapPresent, allNamesPresent: credentialPresent && modelPresent && operatorMapPresent };
  };
  const tag = version.annotations?.['workers/tag'];
  return result('OBSERVED', 'exact-active-version-binding-names-observed', {
    activeDeploymentId: before.deploymentId,
    activeVersionId: before.versionId,
    exactSourceTagMatched: typeof tag === 'string' && SHA.test(tag) ? tag === expectedSha : false,
    claude: peer(names.claude),
    muse: peer(names.muse),
  });
}

// This standalone diagnostic is not invoked by required Gate 0 or global checks.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const receiptFile = 'artifacts/operator-relay-active-version-bindings.json';
  if (process.argv.length !== 3 || process.argv[2] !== '--receipt-file=' + receiptFile) {
    console.error('OPERATOR_RELAY_RECEIPT_PATH_REQUIRED');
    process.exitCode = 1;
  } else {
    let fd;
    try {
      // Refuse symlink directories and reserve a private, new artifact before any provider read.
      if (!lstatSync('artifacts').isDirectory()) throw new Error('RECEIPT_DIRECTORY_INVALID');
      fd = openSync(receiptFile, 'wx', 0o600);
    } catch {
      console.error('OPERATOR_RELAY_RECEIPT_PATH_UNAVAILABLE');
      process.exitCode = 1;
    }
    if (fd !== undefined) {
      try {
        const receipt = await observeActiveOperatorRelayBindingNames({
          accountId: process.env.CF_ACCOUNT_ID?.trim(),
          workerName: process.env.CF_WORKER_NAME?.trim() || 'founder-control-room',
          apiToken: process.env.CF_API_TOKEN?.trim(),
          expectedSha: process.env.EXPECTED_HEAD_SHA?.trim(),
        });
        writeFileSync(fd, JSON.stringify(receipt, null, 2) + '\n', 'utf8');
        console.log('OPERATOR_RELAY_RECEIPT_WRITTEN');
        // A completed observation (even missing names) is not live readiness.
        if (receipt.status !== 'OBSERVED') process.exitCode = 1;
      } catch {
        console.error('OPERATOR_RELAY_RECEIPT_WRITE_FAILED');
        process.exitCode = 1;
      } finally {
        closeSync(fd);
      }
    }
  }
}
