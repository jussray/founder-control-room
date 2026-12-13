// Compatibility entry point for the historical 5W1H / Sales / Devil contract.
import { pathToFileURL } from 'node:url';

export function operatorContractFailures(operator, agents) {
  const failures = [];
  const required = ['## 5W1H operating contract', ...['Who', 'What', 'Where', 'When', 'Why', 'How'].map(x => `- **${x}**`), ...['ANSWERED', 'AUTHORIZED_LOOKUP', 'SAFE_DEFAULT', 'FOUNDER_GATE', 'BLOCKED'].map(x => `\`${x}\``), 'Do not repeat resolved questions', 'no unattended monitoring', 'self-approve'];
  for (const marker of required) {
    if (!operator.includes(marker)) failures.push(`operator contract missing: ${marker}`);
  }
  if (!agents.includes('.agents/skills/founder-control-room-operator/SKILL.md')) failures.push('AGENTS operator activation missing');
  return failures;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await import('./verify-ai-skill-contract.mjs');
}
