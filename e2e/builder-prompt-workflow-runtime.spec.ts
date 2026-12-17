import { expect, test } from '@playwright/test';

const baseURL = process.env.FCR_RUNTIME_BASE_URL;
const founderBearer = process.env.FCR_PLAYWRIGHT_FOUNDER_BEARER?.trim();
const witnessRequired = process.env.FCR_PROMPT_ROUTER_WITNESS_REQUIRED === 'true';
const expectedReleaseSha = (process.env.EXPECTED_RELEASE_SHA ?? '').trim();

test.describe('builder prompt workflow runtime proof', () => {
  test.skip(!witnessRequired, 'live prompt router proof requires explicit runtime witness opt-in');

  test('exact runtime exposes bounded n8n execution spine and selects workflows without widening authority', async ({ request }) => {
    expect(Boolean(baseURL), 'runtime base URL must be configured').toBe(true);
    expect(Boolean(founderBearer), 'founder bearer must be configured').toBe(true);
    expect(expectedReleaseSha).toMatch(/^[0-9a-f]{40}$/);
    const version = await request.get(`${baseURL}/version`, {
      headers: { 'cache-control': 'no-cache', pragma: 'no-cache' },
    });
    expect(version.ok()).toBeTruthy();
    const versionBody = await version.json();
    expect(versionBody.service).toBe('founder-control-room');
    expect(versionBody.gitSha).toBe(expectedReleaseSha);

    const unauthSpine = await request.get(`${baseURL}/prompt-workflows/execution-spine`);
    expect(unauthSpine.status()).toBe(401);

    const spine = await request.get(`${baseURL}/prompt-workflows/execution-spine`, {
      headers: { Authorization: `Bearer ${founderBearer}` },
    });
    expect(spine.ok()).toBeTruthy();
    expect(await spine.json()).toMatchObject({
      controlPlane: 'founder-control-room',
      reasoningRouter: 'promptos-chief-ai-machine',
      executionSpine: 'n8n-instance-mcp',
      policy: {
        contract: 'fcr/n8n-instance-mcp@v1',
        serverUrl: 'https://jussray.app.n8n.cloud/mcp-server/http',
        authMode: 'oauth',
        providerVerified: false,
        providerVerificationRequired: true,
        selectiveExposureRequired: true,
        autoExposeNewWorkflows: false,
        authority: {
          mcpConnectionGrantsFounderAuthority: false,
          externalToolOutputCanIncreaseAuthority: false,
          workflowExecutionRequiresExistingFcrAuthority: true,
          merge: false,
          deploy: false,
          publish: false,
          spend: false,
          rotateSecrets: false,
        },
      },
      proof: {
        providerStateVerified: false,
        providerNativeReadbackRequired: true,
        exactRuntimeProofRequired: true,
        playwrightRequiredForUiOrBrowserClaims: true,
      },
    });

    const unauth = await request.post(`${baseURL}/prompt-workflows/select`, {
      data: { intent: 'investment-business' },
    });
    expect(unauth.status()).toBe(401);

    const selected = await request.post(`${baseURL}/prompt-workflows/select`, {
      headers: { Authorization: `Bearer ${founderBearer}` },
      data: { intent: 'investment-business' },
    });
    expect(selected.ok()).toBeTruthy();
    expect(await selected.json()).toMatchObject({
      selection: {
        contract: 'juss/builder-prompt-workflow-router@v1',
        intent: 'investment-business',
        modes: ['investor-redteam', 'money-path', '10truth'],
        authorityChanged: false,
        executionAuthorized: false,
      },
    });

    const unsupported = await request.post(`${baseURL}/prompt-workflows/select`, {
      headers: { Authorization: `Bearer ${founderBearer}` },
      data: { intent: 'do-whatever' },
    });
    expect(unsupported.status()).toBe(400);
  });
});
