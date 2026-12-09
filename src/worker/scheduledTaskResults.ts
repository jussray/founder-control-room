export interface NamedScheduledTaskResult {
  name: string;
  result: PromiseSettledResult<unknown>;
}

type FailureStage = 'discovery' | 'search_tool_unavailable' | 'search' | 'persistence' | 'notification' | 'unknown';
interface ScheduledFailure {
  task: string;
  state: 'rejected' | 'reported_failed';
  stage: FailureStage;
}
interface ScheduledFailureReceipt {
  event: 'scheduled-task-failures';
  failures: ScheduledFailure[];
}

const TASK_NAMES = new Set([
  'portfolio-verification-enqueue', 'reconciler', 'external-use', 'public-coverage',
  'monday-portfolio-orientation', 'cloudflare-runtime-signal', 'ai-provider-change-watch',
  'github-inbox-watch', 'founder-notification-delivery', 'firecrawl-monitor',
]);

function classifyStage(value: unknown): FailureStage {
  if (typeof value !== 'string') return 'unknown';
  if (value === 'exa_capability_discovery_failed') return 'discovery';
  if (value === 'exa_search_tool_unavailable') return 'search_tool_unavailable';
  if (/^(openai|anthropic|perplexity)_search_failed:/.test(value)) return 'search';
  if (/^ai_provider_change_(coverage|event)_(read|write|ack)_failed:/.test(value)) return 'persistence';
  if (value === 'public_coverage_stage_failed:discovery') return 'discovery';
  if (value === 'public_coverage_stage_failed:search') return 'search';
  if (value === 'public_coverage_stage_failed:search_tool_unavailable') return 'search_tool_unavailable';
  if (value === 'public_coverage_stage_failed:persistence') return 'persistence';
  if (value === 'public_coverage_stage_failed:notification') return 'notification';
  return 'unknown';
}

function classifyReportedFailure(value: unknown): FailureStage | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const result = value as { status?: unknown; warnings?: unknown };
  if (result.status !== 'failed') return null;
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];
  return warnings.map(classifyStage).find(stage => stage !== 'unknown') ?? 'unknown';
}

export function assertScheduledTaskResults(
  tasks: readonly NamedScheduledTaskResult[],
  // eslint-disable-next-line no-console -- bounded metadata-only Worker diagnostics
  report: (receipt: ScheduledFailureReceipt) => void = receipt => console.error(JSON.stringify(receipt)),
): void {
  const failures: ScheduledFailure[] = [];
  for (const task of tasks) {
    const name = TASK_NAMES.has(task.name) ? task.name : 'unknown';
    if (task.result.status === 'rejected') {
      const reason: unknown = task.result.reason;
      failures.push({ task: name, state: 'rejected', stage: classifyStage(reason instanceof Error ? reason.message : reason) });
      continue;
    }
    const stage = classifyReportedFailure(task.result.value);
    if (stage !== null) failures.push({ task: name, state: 'reported_failed', stage });
  }
  if (failures.length === 0) return;
  report({ event: 'scheduled-task-failures', failures });
  const first = failures[0];
  // Keep the invocation red. Never propagate raw provider errors or warning payloads.
  throw new Error(`scheduled_task_${first.state}:${first.task}`);
}
