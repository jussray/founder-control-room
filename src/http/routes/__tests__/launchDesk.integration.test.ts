import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createLaunchDeskRouter } from '../launchDesk.js';

function appWith(router: ReturnType<typeof createLaunchDeskRouter>) {
  const app = express();
  app.use(express.json());
  app.use('/launch-desk', (_req, _res, next) => {
    // Route tests isolate provider behavior; production mount uses requireFounder.
    next();
  }, router);
  return app;
}

const validBrief = {
  brief: 'Introduce a new product line with a clear, useful story.',
  audience: 'Independent business owners who need a simpler workflow.',
  product: 'A small business workflow product. No verified metrics supplied.',
  tone: 'Clear, human, practical',
  channels: ['LinkedIn', 'Instagram'],
  generateImage: false,
};

describe('Launch Desk route', () => {
  it('rejects incomplete briefs before any provider call', async () => {
    const fetchFn = vi.fn();
    const app = appWith(createLaunchDeskRouter({ fetchFn, env: { OPENAI_API_KEY: 'test-key' } as NodeJS.ProcessEnv, authenticate: (_req, _res, next) => next() }));
    const response = await request(app).post('/launch-desk/generate').send({ brief: 'Missing required fields' });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_BRIEF');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('streams a validated package with a tool event and model text deltas', async () => {
    const campaign = {
      campaignName: 'Clear Work, Better Days',
      concept: 'A practical campaign focused on reducing avoidable admin.',
      positioning: 'A simpler way to keep work moving.',
      audienceInsight: 'Small teams value clarity over another complex dashboard.',
      messagePillars: ['Clarity', 'Momentum'],
      variants: [
        { headline: 'Make room for the work', body: 'Keep the moving pieces visible and the next step clear.', channel: 'LinkedIn', angle: 'Practical benefit' },
        { headline: 'Less chasing. More doing.', body: 'Bring the daily handoffs into one clearer workflow.', channel: 'Instagram', angle: 'Problem and payoff' },
        { headline: 'Your next step, made clearer', body: 'A calmer way to move a small team from idea to done.', channel: 'LinkedIn', angle: 'Outcome without unsupported claims' },
      ],
      launchChecklist: [{ priority: 'critical', task: 'Confirm the release scope', owner: 'Product owner', timing: 'Before launch' }],
      riskRegister: [{ severity: 'medium', risk: 'Audience may not understand the product difference', mitigation: 'Test the positioning with representative users.' }],
      ownerChecklist: [{ owner: 'Marketing lead', task: 'Approve copy', doneWhen: 'One channel-ready version is signed off.' }],
      followUpQuestions: ['Which proof points are approved for public use?'],
      imagePrompt: 'A clean editorial image of a small team planning a launch.',
    };
    const frame = (value: unknown) => 'data: ' + JSON.stringify(value) + '\n\n';
    const fetchFn = vi.fn(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(frame({ type: 'response.output_text.delta', delta: JSON.stringify(campaign) })));
        controller.enqueue(new TextEncoder().encode(frame({ type: 'response.completed', response: { output: [] } })));
        controller.close();
      },
    }), { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    const app = appWith(createLaunchDeskRouter({
      fetchFn,
      env: { OPENAI_API_KEY: 'test-key' } as NodeJS.ProcessEnv,
      authenticate: (_req, _res, next) => next(),
    }));
    const response = await request(app).post('/launch-desk/generate').send(validBrief);
    expect(response.status).toBe(200);
    expect(response.text).toContain('event: tool');
    expect(response.text).toContain('validate_campaign_brief');
    expect(response.text).toContain('event: delta');
    expect(response.text).toContain('event: package');
    expect(response.text).toContain('event: done');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('fails closed when the server-side OpenAI key is absent', async () => {
    const fetchFn = vi.fn();
    const app = appWith(createLaunchDeskRouter({ fetchFn, env: {} as NodeJS.ProcessEnv, authenticate: (_req, _res, next) => next() }));
    const response = await request(app).post('/launch-desk/generate').send(validBrief);
    expect(response.status).toBe(503);
    expect(response.body.code).toBe('OPENAI_NOT_CONFIGURED');
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
