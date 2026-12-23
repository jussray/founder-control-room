import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWranglerSecretRegistry } from '../scripts/wrangler-secret-registry.mjs';

test('parses required and optional Worker secret registries without crossing section boundaries', () => {
  const source = `
[secrets]
required = [
  "BOOT_REQUIRED",
]

optional = [
  "LEGACY_COMPAT_TOKEN",
]
`;

  const registry = parseWranglerSecretRegistry(source);

  assert.deepEqual(registry.required, ['BOOT_REQUIRED']);
  assert.deepEqual(registry.optional, ['LEGACY_COMPAT_TOKEN']);
  assert.equal(registry.required.includes('LEGACY_COMPAT_TOKEN'), false);
});

test('fails closed when the same secret appears in both registries', () => {
  const source = `
[secrets]
required = [
  "SHARED_SECRET",
]

optional = [
  "SHARED_SECRET",
]
`;

  assert.throws(
    () => parseWranglerSecretRegistry(source),
    /secret appears in both required and optional registries: SHARED_SECRET/,
  );
});

test('fails closed when either registry block is missing or malformed', () => {
  assert.throws(
    () => parseWranglerSecretRegistry('[secrets]\noptional = ["ONLY_OPTIONAL"]\n'),
    /missing \[secrets\]\.required registry/,
  );
  assert.throws(
    () => parseWranglerSecretRegistry('[secrets]\nrequired = ["ONLY_REQUIRED"]\n'),
    /missing \[secrets\]\.optional registry/,
  );
});

test('comment-only feature secret metadata is Wrangler-safe and remains enforced', () => {
  const source = [
    '[secrets]',
    'required = ["BOOT_REQUIRED"]',
    '# optional = [',
    '#   "REMOTE_READ_TOKEN",',
    '#   # Description is not a secret name.',
    '# ]',
    '',
    '[triggers]',
    'crons = ["* * * * *"]',
  ].join('\n');
  const registry = parseWranglerSecretRegistry(source);
  assert.deepEqual(registry.required, ['BOOT_REQUIRED']);
  assert.deepEqual(registry.optional, ['REMOTE_READ_TOKEN']);
  assert.doesNotMatch(source.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n'), /^\s*optional\s*=/m);
});

test('malformed comment-only optional registry fails closed', () => {
  assert.throws(
    () => parseWranglerSecretRegistry('[secrets]\nrequired = ["BOOT_REQUIRED"]\n# optional = [\n#   "X",\n'),
    /unterminated commented optional secret registry/,
  );
  assert.throws(
    () => parseWranglerSecretRegistry('[secrets]\nrequired = ["BOOT_REQUIRED"]\n# optional = [\n  "X",\n# ]'),
    /non-comment entry in optional secret metadata/,
  );
});

test('keeps the legacy remote MCP static token optional in the real Worker registry', () => {
  const wrangler = readFileSync(new URL('../wrangler.worker.toml', import.meta.url), 'utf8');
  const registry = parseWranglerSecretRegistry(wrangler);

  assert.equal(registry.optional.includes('FCR_REMOTE_MCP_READ_TOKEN'), true);
  assert.equal(registry.required.includes('FCR_REMOTE_MCP_READ_TOKEN'), false);
  assert.equal(registry.optional.includes('FCR_TRUTH_COMPASS_READ_TOKEN'), true);
  assert.equal(registry.required.includes('FCR_TRUTH_COMPASS_READ_TOKEN'), false);
  assert.equal(registry.optional.includes('FCR_SOLCONTINUITY_READ_TOKEN'), true);
  assert.equal(registry.required.includes('FCR_SOLCONTINUITY_READ_TOKEN'), false);
});

test('ignores closing brackets inside TOML comments while parsing secret arrays', () => {
  const source = `
[secrets]
required = [
  # explanatory comment containing a ] character must not close the array
  "BOOT_REQUIRED",
]

optional = [
  "LEGACY_COMPAT_TOKEN",
]
`;

  const registry = parseWranglerSecretRegistry(source);

  assert.deepEqual(registry.required, ['BOOT_REQUIRED']);
  assert.deepEqual(registry.optional, ['LEGACY_COMPAT_TOKEN']);
});

test('keeps Protect Me event ingress credential optional and out of boot requirements', () => {
  const wrangler = readFileSync(new URL('../wrangler.worker.toml', import.meta.url), 'utf8');
  const registry = parseWranglerSecretRegistry(wrangler);
  assert.equal(registry.optional.filter(name => name === 'FCR_PROTECT_EVENT_INGEST_SECRET').length, 1);
  assert.equal(registry.required.includes('FCR_PROTECT_EVENT_INGEST_SECRET'), false);
});

test('declares the external-use GitHub reader credential as optional and never a plain variable', () => {
  const wrangler = readFileSync(new URL('../wrangler.worker.toml', import.meta.url), 'utf8');
  const registry = parseWranglerSecretRegistry(wrangler);
  assert.ok(registry.optional.includes('MCP_GITHUB_TOKEN'));
  assert.equal(registry.required.includes('MCP_GITHUB_TOKEN'), false);
  assert.doesNotMatch(wrangler, /^\s*MCP_GITHUB_TOKEN\s*=/m);
});
