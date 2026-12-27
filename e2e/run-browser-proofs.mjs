import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const full = 'direct-browser-run.mjs:full';
const workbench = 'direct-browser-run.mjs:capability-workbench';
const terminal = 'direct-browser-run.mjs:guarded-terminal';
const callback = 'pages-auth-callback-proof.mjs';
const truth = 'truth-console-proof.mjs';
const member = 'member-entry-proof.mjs';
const home = 'founder-home-dashboard-proof.mjs';
const proofGateDraft = 'proof-gate-draft-browser-proof.mjs';

export const browserProofs = Object.freeze([callback, full, workbench, terminal, truth, member, home, proofGateDraft]);

// The full journey and guarded terminal each wait for real limiter resets.
// Run them on their own loopback servers and auth bridges. The third group
// retains the existing order between the remaining independent proofs.
const parallelGroups = [[full], [terminal], [callback, truth, workbench, member, home, proofGateDraft]];

async function runProof(name) {
  const start = performance.now();
  const [script, scenario] = name.split(':');
  const file = fileURLToPath(new URL(script, import.meta.url));
  return new Promise((done) => {
    const child = spawn(process.execPath, [file], {
      stdio: 'inherit',
      env: scenario ? { ...process.env, FCR_E2E_SCENARIO: scenario } : process.env,
    });
    let spawnError;
    child.on('error', (error) => { spawnError = error; });
    child.once('close', (code, signal) => {
      const detail = spawnError?.message ?? (signal ? 'signal ' + signal : 'exit ' + code);
      console.log('[browser-proof] %s %sms %s', name, Math.round(performance.now() - start), detail);
      if (spawnError || code !== 0) done({ name, detail });
      else done(null);
    });
  });
}

export async function runBrowserProofs({ serial = false, run = runProof } = {}) {
  const groups = serial ? [browserProofs] : parallelGroups;
  const results = await Promise.all(groups.map(async (group) => {
    const failures = [];
    for (const name of group) {
      try {
        const failure = await run(name);
        if (failure) failures.push(failure);
      } catch (error) {
        failures.push({ name, detail: String(error) });
      }
    }
    return failures;
  }));
  return results.flat();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const failures = await runBrowserProofs({ serial: process.env.FCR_BROWSER_PROOFS_SERIAL === '1' });
  if (failures.length) {
    failures.forEach(({ name, detail }) => console.error('[browser-proof] FAILED %s: %s', name, detail));
    process.exitCode = 1;
  }
}
