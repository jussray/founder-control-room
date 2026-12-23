import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function classifyGate0VerifierResult(exitCode, output) {
  if (!Number.isInteger(exitCode) || typeof output !== 'string') return 'blocked';
  const exactOutput = output.trim();

  if (exitCode === 0 && exactOutput === 'GATE0_PROVIDER_AUTHORITY_VERIFIED') {
    return 'verified';
  }

  if (exitCode === 1 && exactOutput === 'GATE0_AUDIT_MISSING') {
    return 'audit_missing';
  }

  if (exitCode === 1 && exactOutput === 'GATE0_AUDIT_PENDING') return 'audit_pending';
  return 'blocked';
}

function main() {
  const [exitCodeText, outputPath] = process.argv.slice(2);
  const exitCode = Number(exitCodeText);
  if (exitCodeText === undefined || !Number.isInteger(exitCode) || !outputPath) {
    console.error('Usage: node classify-gate0-recovery.mjs <exit-code> <output-file>');
    process.exitCode = 2;
    return;
  }

  let output;
  try {
    output = readFileSync(outputPath, 'utf8');
  } catch {
    console.error('Unable to read Gate 0 verifier output; recovery blocked.');
    process.exitCode = 2;
    return;
  }

  process.stdout.write(classifyGate0VerifierResult(exitCode, output) + String.fromCharCode(10));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
