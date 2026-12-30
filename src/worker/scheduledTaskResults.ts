export interface NamedScheduledTaskResult {
  name: string;
  result: PromiseSettledResult<unknown>;
}

type FailureStage = 'github_app_key_absent' | 'discovery' | 'search_tool_unavailable' | 'search' | 'persistence' | 'notification' | 'runtime_identity' | 'project_registration' | 'unknown';
type RuntimeSignalFailureReason = 'runtime_sha_unavailable' | 'project_unavailable';
interface ScheduledFailure {
  task: string;
  state: 'rejected' | 'reported_failed' | 'sentinel_config_blocked';
  stage: FailureStage;
  reason?: RuntimeSignalFailureReason;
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

// Known founder-gated configuration absence (GitHub App private key not yet
// installed on the Worker) is a sentinel, not a per-minute invocation throw:
// the receipt below stays error-visible for alerting, but a cron tick whose
// only failures are this named config block does not throw. Every other
// failure keeps the red invocation. Exact providerFactory messages only;
// raw reasons never enter the receipt.
const GITHUB_APP_KEY_ABSENT_MESSAGES = [
  'GitHub App authentication is incomplete; set both GITHUB_APP_ID and GITHUB_PRIVATE_KEY or neither',
  'GitHub authentication is not configured; set GITHUB_APP_ID and GITHUB_PRIVATE_KEY or a local GITHUB_TOKEN fallback',
  'GITHUB_APP_ID and GITHUB_PRIVATE_KEY must be configured together',
] as const;

function isGitHubAppKeyAbsent(value: unknown): boolean {
  const message = value instanceof Error ? value.message : value;
  return typeof message === 'string'
    && (GITHUB_APP_KEY_ABSENT_MESSAGES as readonly string[]).includes(message);
}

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

function classifyReportedFailure(task: string, value: unknown): Pick<ScheduledFailure, 'stage' | 'reason'> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const result = value as { status?: unknown; warnings?: unknown; reason?: unknown };
  if (result.status !== 'failed') return null;
  // Only this task's two contract values may enter the receipt. Ignore raw provider reasons.
  if (task === 'cloudflare-runtime-signal') {
    if (result.reason === 'runtime_sha_unavailable') {
      return { stage: 'runtime_identity', reason: 'runtime_sha_unavailable' };
    }
    if (result.reason === 'project_unavailable') {
      return { stage: 'project_registration', reason: 'project_unavailable' };
    }
  }
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];
  return { stage: warnings.map(classifyStage).find(stage => stage !== 'unknown') ?? 'unknown' };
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
      if (isGitHubAppKeyAbsent(reason)) {
        failures.push({ task: name, state: 'sentinel_config_blocked', stage: 'github_app_key_absent' });
        continue;
      }
      failures.push({ task: name, state: 'rejected', stage: classifyStage(reason instanceof Error ? reason.message : reason) });
      continue;
    }
    const failure = classifyReportedFailure(name, task.result.value);
    if (failure !== null) failures.push({ task: name, state: 'reported_failed', ...failure });
  }
  if (failures.length === 0) return;
  report({ event: 'scheduled-task-failures', failures });
  const first = failures.find(failure => failure.state !== 'sentinel_config_blocked');
  if (!first) return; // sentinel-only tick: error-visible above, no throw
  // Keep the invocation red. Never propagate raw provider errors or warning payloads.
  throw new Error(`scheduled_task_${first.state}:${first.task}`);
}
