import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const fcr = 'https://foundercontrolroom.org';
const provider = 'https://oojzfmmywbvficgybaxd.supabase.co';
const revision = /^[a-f0-9]{40}$/;
const redirects = new Set([302, 303, 307, 308]);

function location(response) {
  try {
    const target = new URL(response.headers.get('location') ?? '');
    return target.username || target.password || target.hash ? null : target;
  } catch { return null; }
}

export async function checkGoogleHandoff({ fetchImpl = fetch, expectedRelease, sourceCommit }) {
  if (!revision.test(expectedRelease ?? '') || !revision.test(sourceCommit ?? '')) {
    throw new Error('An exact deployment SHA and witness SHA are required.');
  }
  const receipt = {
    schemaVersion: 1, check: 'fcr-google-handoff', environment: 'production',
    sourceCommit, expectedRelease, observedRelease: null, releaseIdentity: 'unverified',
    routeStatus: null, providerStatus: null, handoff: 'UNVERIFIED',
    fullSignInVerified: false, emailDeliveryVerified: false, authorizationGranted: false,
  };
  const request = (url) => fetchImpl(url, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
  try {
    const version = await request(fcr + '/version');
    if (version.ok) {
      const { gitSha } = await version.json();
      if (typeof gitSha === 'string' && revision.test(gitSha)) {
        receipt.observedRelease = gitSha;
        receipt.releaseIdentity = gitSha === expectedRelease ? 'match' : 'mismatch';
      }
    }
  } catch { /* Record unverified independently of auth. */ }

  try {
    const start = await request(fcr + '/auth/google');
    receipt.routeStatus = start.status;
    const target = location(start);
    if (!redirects.has(start.status) || target?.origin !== provider ||
        target.pathname !== '/auth/v1/authorize' ||
        target.searchParams.getAll('provider').join(',') !== 'google' ||
        target.searchParams.getAll('redirect_to').join(',') !== fcr + '/auth/callback') {
      receipt.handoff = 'FCR_REDIRECT_NOT_VERIFIED';
      return receipt;
    }
    const hop = await request(target.href);
    receipt.providerStatus = hop.status;
    if (hop.status === 400) {
      const body = await hop.json().catch(() => ({}));
      if (body?.error_code === 'validation_failed' && /provider is not enabled/i.test(body?.msg ?? '')) {
        receipt.handoff = 'GOOGLE_PROVIDER_DISABLED';
        return receipt;
      }
    }
    const consent = location(hop);
    // Stop here. Do not contact Google, send email, store state, or log URLs.
    receipt.handoff = redirects.has(hop.status) && consent?.origin === 'https://accounts.google.com'
      && consent.pathname.startsWith('/o/oauth2/')
      ? 'GOOGLE_CONSENT_REDIRECT_VERIFIED' : 'PROVIDER_REDIRECT_NOT_VERIFIED';
  } catch {
    receipt.handoff = 'HANDOFF_REQUEST_FAILED';
  }
  return receipt;
}

export function isVerifiedHandoff(receipt) {
  return receipt.releaseIdentity === 'match' && receipt.handoff === 'GOOGLE_CONSENT_REDIRECT_VERIFIED';
}

async function main() {
  const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (sourceCommit !== process.env.GITHUB_SHA) throw new Error('Trusted witness source does not match GITHUB_SHA.');
  await mkdir('test-results', { recursive: true });
  const output = 'test-results/fcr-google-handoff.json';
  const receipt = await checkGoogleHandoff({ expectedRelease: process.env.EXPECTED_RELEASE_SHA, sourceCommit });
  const report = JSON.stringify(receipt, null, 2) + '\n';
  await writeFile(output, report);
  process.stdout.write(report);
  if (!isVerifiedHandoff(receipt)) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(() => { console.error('FCR Google handoff preflight failed.'); process.exitCode = 1; });
}
