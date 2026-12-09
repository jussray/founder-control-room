import { createPublicKey } from 'node:crypto';
import { createWindowReader, validateWindowRequest, type AwarenessReadRpc, type WindowRequest } from './read-window.mjs';

const PROJECT = 'founder-control-room';
const REPOSITORY = 'jussray/founder-control-room';
const ID = /^[a-z0-9][a-z0-9_.:-]{0,127}$/;
const CLIENT_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/;
function config(env: NodeJS.ProcessEnv) {
  if (env.FCR_AWARENESS_READ_ENABLED !== 'true') return null;
  const environment = env.FCR_AWARENESS_READ_ENVIRONMENT ?? '';
  const ledgerKeyId = env.FCR_AWARENESS_LEDGER_KEY_ID ?? '';
  const pem = (env.FCR_AWARENESS_LEDGER_PUBLIC_KEY ?? '').replaceAll('\\n', '\n').trim();
  const rawClients = env.FCR_AWARENESS_READ_CLIENT_IDS ?? '';
  const clientIds = rawClients.split(',').map(x => x.trim());
  if (!ID.test(environment) || !ID.test(ledgerKeyId) ||
      !pem.startsWith('-----BEGIN PUBLIC KEY-----') || !pem.endsWith('-----END PUBLIC KEY-----') || pem.length > 2048 ||
      !rawClients || rawClients.length > 4096 || clientIds.length > 20 ||
      clientIds.some(x => !CLIENT_ID.test(x)) || new Set(clientIds).size !== clientIds.length) return null;
  try {
    const ledgerPublicKey = createPublicKey(pem);
    if (ledgerPublicKey.asymmetricKeyType !== 'ed25519') return null;
    return {environment, ledgerKeyId, ledgerPublicKey, clientIds};
  } catch { return null; }
}
export function awarenessReadAuthorized(env: NodeJS.ProcessEnv, identity: {authMode: string; clientId: string}, projects: ReadonlySet<string>): boolean {
  if (identity.authMode !== 'oauth' || !projects.has(PROJECT)) return false;
  const selected = config(env);
  return selected !== null && selected.clientIds.includes(identity.clientId);
}
export function parseAwarenessWindow(value: unknown): WindowRequest {
  return validateWindowRequest(value);
}
export async function readConfiguredAwarenessWindow(env: NodeJS.ProcessEnv, request: WindowRequest, rpc: AwarenessReadRpc) {
  const selected = config(env);
  if (!selected) throw new Error('awareness read not enabled');
  return createWindowReader({
    scope: {project: PROJECT, repository: REPOSITORY, environment: selected.environment},
    ledgerKeyId: selected.ledgerKeyId, ledgerPublicKey: selected.ledgerPublicKey, rpc,
  })(request);
}
