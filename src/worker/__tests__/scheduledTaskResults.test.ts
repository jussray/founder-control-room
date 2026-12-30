import { describe, expect, it, vi } from 'vitest';
import { assertScheduledTaskResults } from '../scheduledTaskResults.js';

describe('scheduled task result propagation', () => {
  it('accepts all-fulfilled scheduled work', () => {
    expect(() => assertScheduledTaskResults([
      { name: 'reconciler', result: { status: 'fulfilled', value: undefined } },
      { name: 'external-use', result: { status: 'fulfilled', value: { status: 'sent' } } },
    ])).not.toThrow();
  });

  it('surfaces a later task rejection instead of silently discarding it', () => {
    const externalUseFailure = new Error('external-use failed');

    expect(() => assertScheduledTaskResults([
      { name: 'reconciler', result: { status: 'fulfilled', value: undefined } },
      { name: 'external-use', result: { status: 'rejected', reason: externalUseFailure } },
    ])).toThrow('scheduled_task_rejected:external-use');
  });

  it('surfaces a fulfilled task that reports a failed outcome', () => {
    expect(() => assertScheduledTaskResults([
      { name: 'reconciler', result: { status: 'fulfilled', value: undefined } },
      { name: 'external-use', result: { status: 'fulfilled', value: { status: 'failed' } } },
    ])).toThrow('scheduled_task_reported_failed:external-use');
  });
});

describe('scheduled failure diagnostics', () => {
  it('reports all failures without exposing raw provider messages', () => {
    const report = vi.fn();
    const secret = 'synthetic-secret-should-not-leak';
    expect(() => assertScheduledTaskResults([
      { name: 'ai-provider-change-watch', result: { status: 'fulfilled', value: { status: 'failed', warnings: ['exa_capability_discovery_failed'] } } },
      { name: 'public-coverage', result: { status: 'fulfilled', value: { status: 'failed', warnings: ['public_coverage_stage_failed:notification'] } } },
      { name: 'external-use', result: { status: 'rejected', reason: new Error(secret) } },
      { name: secret, result: { status: 'rejected', reason: secret } },
    ], report)).toThrow('scheduled_task_reported_failed:ai-provider-change-watch');
    expect(report).toHaveBeenCalledExactlyOnceWith({ event: 'scheduled-task-failures', failures: [
      { task: 'ai-provider-change-watch', state: 'reported_failed', stage: 'discovery' },
      { task: 'public-coverage', state: 'reported_failed', stage: 'notification' },
      { task: 'external-use', state: 'rejected', stage: 'unknown' },
      { task: 'unknown', state: 'rejected', stage: 'unknown' },
    ] });
    expect(JSON.stringify(report.mock.calls)).not.toContain(secret);
  });
  it('distinguishes search capability absence, search, and persistence', () => {
    const report = vi.fn();
    expect(() => assertScheduledTaskResults([
      { name: 'public-coverage', result: { status: 'fulfilled', value: { status: 'failed', warnings: ['public_coverage_stage_failed:search_tool_unavailable'] } } },
      { name: 'ai-provider-change-watch', result: { status: 'fulfilled', value: { status: 'failed', warnings: ['openai_search_failed:synthetic-private-detail'] } } },
      { name: 'ai-provider-change-watch', result: { status: 'rejected', reason: new Error('ai_provider_change_coverage_write_failed:synthetic-private-detail') } },
    ], report)).toThrow();
    expect(report.mock.calls[0]?.[0].failures.map((f: { stage: string }) => f.stage)).toEqual(['search_tool_unavailable', 'search', 'persistence']);
    expect(JSON.stringify(report.mock.calls)).not.toContain('synthetic-private-detail');
  });
  it('does not emit failure diagnostics for successful or skipped tasks', () => {
    const report = vi.fn();
    expect(() => assertScheduledTaskResults([
      { name: 'reconciler', result: { status: 'fulfilled', value: undefined } },
      { name: 'public-coverage', result: { status: 'fulfilled', value: { status: 'quiet' } } },
      { name: 'ai-provider-change-watch', result: { status: 'fulfilled', value: { status: 'skipped' } } },
    ], report)).not.toThrow();
    expect(report).not.toHaveBeenCalled();
  });
});

describe('runtime signal failure diagnostics', () => {
  it.each([
    ['runtime_sha_unavailable', 'runtime_identity'],
    ['project_unavailable', 'project_registration'],
  ] as const)('preserves the fixed %s reason without masking the cron failure', (reason, stage) => {
    const report = vi.fn();
    expect(() => assertScheduledTaskResults([
      { name: 'cloudflare-runtime-signal', result: { status: 'fulfilled', value: { status: 'failed', reason } } },
    ], report)).toThrow('scheduled_task_reported_failed:cloudflare-runtime-signal');
    expect(report).toHaveBeenCalledExactlyOnceWith({
      event: 'scheduled-task-failures',
      failures: [{ task: 'cloudflare-runtime-signal', state: 'reported_failed', stage, reason }],
    });
  });

  it('does not emit unknown reasons or trust the runtime reason from another task', () => {
    const report = vi.fn();
    expect(() => assertScheduledTaskResults([
      { name: 'cloudflare-runtime-signal', result: { status: 'fulfilled', value: { status: 'failed', reason: 'private-provider-payload' } } },
      { name: 'reconciler', result: { status: 'fulfilled', value: { status: 'failed', reason: 'project_unavailable' } } },
    ], report)).toThrow();
    expect(report).toHaveBeenCalledExactlyOnceWith({ event: 'scheduled-task-failures', failures: [
      { task: 'cloudflare-runtime-signal', state: 'reported_failed', stage: 'unknown' },
      { task: 'reconciler', state: 'reported_failed', stage: 'unknown' },
    ] });
    expect(JSON.stringify(report.mock.calls)).not.toContain('private-provider-payload');
  });
});

describe('github app key absent sentinel', () => {
  it('reports the named config block without throwing', () => {
    const report = vi.fn();
    expect(() => assertScheduledTaskResults([
      { name: 'reconciler', result: { status: 'rejected', reason: new Error('GitHub App authentication is incomplete; set both GITHUB_APP_ID and GITHUB_PRIVATE_KEY or neither') } },
    ], report)).not.toThrow();
    expect(report).toHaveBeenCalledExactlyOnceWith({ event: 'scheduled-task-failures', failures: [
      { task: 'reconciler', state: 'sentinel_config_blocked', stage: 'github_app_key_absent' },
    ] });
  });
  it('still throws when any other failure rides along', () => {
    const report = vi.fn();
    expect(() => assertScheduledTaskResults([
      { name: 'reconciler', result: { status: 'rejected', reason: new Error('GITHUB_APP_ID and GITHUB_PRIVATE_KEY must be configured together') } },
      { name: 'external-use', result: { status: 'rejected', reason: new Error('boom') } },
    ], report)).toThrow('scheduled_task_rejected:external-use');
    expect(report.mock.calls[0]?.[0].failures).toHaveLength(2);
  });
});
