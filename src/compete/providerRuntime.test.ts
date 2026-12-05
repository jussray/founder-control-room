import { describe, expect, it } from 'vitest';
import { runCompeteProvider } from './providerRuntime.js';

const config = { provider: 'openai' as const, model: 'test-model', apiKey: 'fixture-only' };
function response(answer: string, withUsage = true) {
  return new Response(JSON.stringify({
    id: 'fixture-response',
    output_text: JSON.stringify({ answer }),
    ...(withUsage ? { usage: { input_tokens: 12, output_tokens: 4 } } : {}),
  }), { status: 200 });
}
describe('compete provider runtime', () => {
  it('uses one provider, scores fixed cases, and preserves reported usage without inventing cost', async () => {
    const answers = ['42', 'blue', '4'];
    let calls = 0;
    const fetchFn: typeof fetch = async (url, init) => {
      expect(String(url)).toBe('https://api.openai.com/v1/responses');
      const body = JSON.parse(String(init?.body));
      expect(body.max_output_tokens).toBe(128);
      expect(body.store).toBe(false);
      return response(answers[calls++]);
    };
    const result = await runCompeteProvider(config, { fetchFn });
    expect(calls).toBe(3);
    expect(result.complete).toBe(true);
    expect(result.successRate).toBe(1);
    expect(result.attempts[0].usage?.inputTokens).toBe(12);
    expect(result.costMicros).toBeNull();
    expect(result.evidenceStatus).toBe('injected-transport');
  });

  it('records wrong answers as failures and never labels injected observations verified', async () => {
    const result = await runCompeteProvider(config, { fetchFn: async () => response('wrong', false) });
    expect(result.successRate).toBe(0);
    expect(result.attempts.every(a => !a.passed && a.usage === null)).toBe(true);
    expect(result.durationPerSuccessMs).toBeNull();
    expect(result.evidenceStatus).toBe('injected-transport');
  });

  it('stops after transport failure without fallback or retry and does not rank incomplete runs', async () => {
    let calls = 0;
    const fetchFn: typeof fetch = async () => { calls++; throw new Error('private fixture error'); };
    const result = await runCompeteProvider(config, { fetchFn });
    expect(calls).toBe(1);
    expect(result.complete).toBe(false);
    expect(result.unattempted).toBe(2);
    expect(result.successRate).toBeNull();
    expect(result.attempts[0].passed).toBe(false);
    expect(JSON.stringify(result)).not.toContain('private fixture error');
  });

  it('rejects a caller-controlled provider URL before sending a request', async () => {
    const unsafe = { ...config, baseUrl: 'https://example.invalid' };
    let calls = 0;
    await expect(runCompeteProvider(unsafe, { fetchFn: async () => { calls++; return response('42'); } })).rejects.toThrow();
    expect(calls).toBe(0);
  });

  it('uses the existing Anthropic adapter without fallback', async () => {
    let calls = 0;
    const answers = ['42', 'blue', '4'];
    const fetchFn: typeof fetch = async (url) => {
      expect(String(url)).toBe('https://api.anthropic.com/v1/messages');
      return new Response(JSON.stringify({ id: 'fixture', content: [{ type: 'text', text: JSON.stringify({ answer: answers[calls++] }) }], usage: { input_tokens: 12, output_tokens: 4 } }), { status: 200 });
    };
    const result = await runCompeteProvider({ ...config, provider: 'anthropic' }, { fetchFn });
    expect(result.successRate).toBe(1);
    expect(calls).toBe(3);
  });
});
