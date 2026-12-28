import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCanonicalState } from '../public/control-room/project-shell-ui.js';

test('each project reads its own same-origin shell, not Bip by default', async () => {
  const calls = [];
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (path, options) => {
      calls.push(path);
      assert.equal(options.cache, 'no-store');
      assert.equal(options.credentials, 'same-origin');
      const slug = path.split('/')[2];
      return { ok: true, json: async () => ({ contract: 'fcr/project-shell-state@v1', project: {slug}, definition: {projectSlug:slug}, canonical: {classification:'unknown'} }) };
    };
    for (const slug of ['sekret-bip', 'promptos', 'chief-ai-machine', 'founder-control-room']) {
      assert.equal((await loadCanonicalState(slug)).project.slug, slug);
    }
    assert.equal(new Set(calls).size, 4);
    await assert.rejects(loadCanonicalState('../other'), /invalid project/);
  } finally { globalThis.fetch = original; }
});

test('mis-scoped project responses and unavailable auth do not render evidence', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ok: true, json: async () => ({contract:'fcr/project-shell-state@v1', project:{slug:'sekret-bip'}, canonical:{classification:'verified'}})});
    await assert.rejects(loadCanonicalState('promptos'), /project scope mismatch/);
    globalThis.fetch = async () => ({ok: false, status: 403});
    await assert.rejects(loadCanonicalState('promptos'), /HTTP 403/);
  } finally { globalThis.fetch = original; }
});
