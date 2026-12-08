import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../scripts/build-pages.mjs', import.meta.url));

test('Cloudflare Pages build validator remains parseable by Node', () => {
  assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', script], { stdio: 'pipe' }));
});

import { localAssetReferences } from '../scripts/pages-asset-references.mjs';

test('resolves relative, root-relative, and query-bearing local asset references', () => {
  const markup = `<!doctype html><html><head>
    <link rel="stylesheet" href="./quickscan.css">
    <script src="quickscan.js?v=2"></script>
    <script src="/missing.js?v=1#x"></script>
    <link rel="stylesheet" href="../shared/site.css">
    <link rel="canonical" href="https://www.foundercontrolroom.org/x">
    <script src="//cdn.example.com/a.js"></script>
    <link rel="icon" href="data:image/png;base64,AA==">
    <a href="#top"></a></head><body></body></html>`;
  assert.deepEqual(localAssetReferences(markup, 'control-room/quickscan.html').map(r => [r.path, r.escapes]), [
    ['control-room/quickscan.css', false],
    ['control-room/quickscan.js', false],
    ['missing.js', false],
    ['shared/site.css', false],
  ]);
});

test('flags references that resolve above the output root', () => {
  const refs = localAssetReferences('<script src="../../etc/passwd"></script>', 'control-room/page.html');
  assert.equal(refs.length, 1);
  assert.equal(refs[0].escapes, true);
});

test('security.txt preserves one approved disclosure with a fresh expiry and path-specific plain text', async () => {
  const path = '/.well-known/security.txt';
  const [raw, headers] = await Promise.all([
    readFile(new URL(`../public${path}`, import.meta.url), 'utf8'),
    readFile(new URL('../public/_headers', import.meta.url), 'utf8'),
  ]);
  const fields = new Map();
  for (const line of raw.trimEnd().split(/\r?\n/)) {
    const field = /^([A-Za-z-]+): (.+)$/.exec(line);
    assert.ok(field, 'malformed security.txt field');
    const [, name, value] = field;
    const key = name.toLowerCase();
    assert.ok(!fields.has(key), `duplicate security.txt field: ${name}`);
    fields.set(key, value);
  }
  assert.equal(fields.size, 4);
  assert.equal(fields.get('contact'), 'mailto:support@foundercontrolroom.org');
  assert.equal(fields.get('preferred-languages'), 'en');
  assert.equal(fields.get('canonical'), `https://foundercontrolroom.org${path}`);
  const expiry = fields.get('expires') ?? '';
  const parsedExpiry = Date.parse(expiry);
  assert.ok(Number.isFinite(parsedExpiry), 'security.txt expiry must be a valid timestamp');
  assert.equal(new Date(parsedExpiry).toISOString(), expiry);
  assert.ok(parsedExpiry > Date.now(), 'security.txt expiry must be renewed with approval');

  const blocks = headers.split(/\r?\n\r?\n/).map((block) => block.split(/\r?\n/));
  const matchingRules = blocks.filter(([route]) => route === path);
  assert.equal(matchingRules.length, 1);
  assert.deepEqual(matchingRules[0].slice(1).filter((line) => line.trim().toLowerCase().startsWith('content-type:')), ['  Content-Type: text/plain; charset=utf-8']);
});
