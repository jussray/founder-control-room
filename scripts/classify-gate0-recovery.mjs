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
    console.error('GATE0_RECOVERY_USAGE_INVALID');
    process.exitCode = 2;
    return;
  }

  let output;
  try {
    output = readFileSync(outputPath, 'utf8');
  } catch {
    console.error('GATE0_RECOVERY_OUTPUT_READ_FAILED');
    process.exitCode = 2;
    return;
  }

  const classification = classifyGate0VerifierResult(exitCode, output);
  switch (classification) {
    case 'verified': console.log('GATE0_PROVIDER_AUTHORITY_VERIFIED'); break;
    case 'audit_missing': console.log('GATE0_AUDIT_MISSING'); break;
    case 'audit_pending': console.log('GATE0_AUDIT_PENDING'); break;
    default: console.log('GATE0_RECOVERY_BLOCKED'); break;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
