import { createHash } from 'node:crypto';
import {
  runStructuredJson,
  StructuredProviderError,
  type StructuredProviderConfig,
  type StructuredJsonUsage,
} from '../aiRuntime/structuredProvider.js';

const SYSTEM = 'Solve the synthetic task. Return a JSON object with exactly one string field, answer.';
const SCHEMA = {
  type: 'object',
  properties: { answer: { type: 'string' } },
  required: ['answer'],
  additionalProperties: false,
};
const MAX_OUTPUT_TOKENS = 128;
const CASES = [
  { id: 'arithmetic', prompt: 'Return the sum of 19 and 23 as digits.', expected: '42' },
  { id: 'extraction', prompt: 'Extract the color value from {"color":"blue","count":4}.', expected: 'blue' },
  { id: 'counting', prompt: 'Return the number of items in [1,2,3,4] as digits.', expected: '4' },
] as const;
const WORKLOAD_HASH = createHash('sha256')
  .update(JSON.stringify(['compete-smoke-v1', SYSTEM, SCHEMA, MAX_OUTPUT_TOKENS, CASES]))
  .digest('hex');

interface Attempt {
  id: string;
  passed: boolean;
  durationMs: number;
  usage: StructuredJsonUsage | null;
  responseId: string | null;
  error: 'provider-error' | 'runtime-error' | null;
}
function answerIs(output: unknown, expected: string): boolean {
  if (!output || typeof output !== 'object' || Array.isArray(output)) return false;
  const value = output as Record<string, unknown>;
  return Object.keys(value).length === 1 && value.answer === expected;
}
function tokenCount(value: number | null): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function sanitizeUsage(usage: StructuredJsonUsage | undefined): StructuredJsonUsage | null {
  return usage ? {
    inputTokens: tokenCount(usage.inputTokens),
    outputTokens: tokenCount(usage.outputTokens),
    cacheReadInputTokens: tokenCount(usage.cacheReadInputTokens),
    cacheCreationInputTokens: tokenCount(usage.cacheCreationInputTokens),
  } : null;
}
/**
 * Server-side smoke benchmark only. Callers must independently establish spending
 * authority before invocation. No arbitrary prompts, URLs, fallback or retries.
 * Provider-reported usage is not a billing receipt or independent verification.
 */
export async function runCompeteProvider(
  config: StructuredProviderConfig,
  dependencies: { fetchFn?: typeof fetch } = {},
) {
  if (!['openai', 'anthropic'].includes(config.provider) ||
      !/^[a-zA-Z0-9._:-]{1,128}$/.test(config.model) ||
      !config.apiKey.trim() || config.baseUrl !== undefined) {
    throw new Error('Invalid fixed-origin benchmark provider configuration');
  }
  const attempts: Attempt[] = [];
  for (const task of CASES) {
    const start = performance.now();
    try {
      const result = await runStructuredJson(
        [{ provider: config.provider, model: config.model, apiKey: config.apiKey }],
        { schemaName: 'compete_answer', schema: SCHEMA, systemPrompt: SYSTEM,
          userPrompt: task.prompt, maxOutputTokens: MAX_OUTPUT_TOKENS },
        { fetchFn: dependencies.fetchFn, timeoutMs: 10_000, maxResponseBytes: 16_384 },
      );
      attempts.push({
        id: task.id, passed: answerIs(result.output, task.expected),
        durationMs: performance.now() - start, usage: sanitizeUsage(result.usage),
        responseId: result.responseId && /^[a-zA-Z0-9_-]{1,200}$/.test(result.responseId)
          ? result.responseId : null,
        error: null,
      });
    } catch (error) {
      attempts.push({
        id: task.id, passed: false, durationMs: performance.now() - start,
        usage: null, responseId: null,
        error: error instanceof StructuredProviderError ? 'provider-error' : 'runtime-error',
      });
      break;
    }
  }
  const complete = attempts.length === CASES.length && attempts.every(a => a.error === null);
  const successes = attempts.filter(a => a.passed).length;
  return {
    contract: 'juss/compete-provider-smoke@v1' as const,
    workloadHash: WORKLOAD_HASH,
    provider: config.provider,
    model: config.model,
    attempts,
    complete,
    unattempted: CASES.length - attempts.length,
    successRate: complete ? successes / CASES.length : null,
    durationPerSuccessMs: complete && successes
      ? attempts.reduce((sum, a) => sum + a.durationMs, 0) / successes : null,
    costMicros: null,
    evidenceStatus: dependencies.fetchFn ? 'injected-transport' as const : 'provider-reported-unverified' as const,
    executionAllowed: false as const,
  };
}
