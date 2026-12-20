import { appendFile, readFile } from 'node:fs/promises';
import { FOUNDER_OS_LAB_PROJECT_ADAPTERS } from '../src/founder-os-lab/projectAdapters.ts';
import { planFreshnessIncident } from './project-adapter-triage.mjs';

const receipt = JSON.parse(await readFile(process.env.PROJECT_ADAPTER_FRESHNESS_RECEIPT
  ?? 'test-results/project-adapter-freshness.json', 'utf8'));
const proposal = planFreshnessIncident(receipt, {
  checkoutSha: process.env.EXPECTED_HEAD_SHA,
  runId: process.env.GITHUB_RUN_ID,
  runAttempt: process.env.GITHUB_RUN_ATTEMPT,
  adapters: FOUNDER_OS_LAB_PROJECT_ADAPTERS,
});
const message = '### Project adapter drift review\n\n'
  + 'Decision: ' + proposal.decision + ' (' + proposal.reason + ').\n\n'
  + 'Review the retained same-run freshness receipt for exact source evidence. '
  + 'This proposal authorizes no issue writes, contract promotion, merge or deployment.\n';
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, message, 'utf8');
process.stdout.write(message);
