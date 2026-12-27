import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import test from 'node:test';
import { scanAddedLines } from '../scripts/verify-sauce-guard-egress.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const entrypoints = ["AGENTS.md","GLOBAL_AI.md","CHATGPT.md","CLAUDE.md","CODEX.md","GEMINI.md","PERPLEXITY.md","AGENTS_FOUNDER_INTELLIGENCE.md"];
const skill = 'jussray/founder-control-room/.agents/skills/sauce-guard/SKILL.md';

test('all contributor and AI-agent entry points inherit canonical Sauce Guard', () => {
  for (const path of entrypoints) {
    const content = read(path);
    assert.ok(content.includes(skill), `${path}: canonical skill`);
    assert.ok(content.includes('Current You'), `${path}: exact approval`);
    assert.ok(content.includes('provider readback'), `${path}: publication proof`);
    assert.ok(content.includes('verify-sauce-guard-egress.mjs'), `${path}: logger guard`);
  }
});

test('dynamic log arguments are blocked, while fixed opaque event codes are allowed', () => {
  const wrap = line => `diff --git a/src/thing.ts b/src/thing.ts\n+++ b/src/thing.ts\n@@ -1 +1 @@\n+${line}\n`;
  assert.deepEqual(scanAddedLines(wrap("console.error('SAUCE_GUARD_REQUEST_DENIED');")), []);
  for (const line of [
    'console.log(userId);',
    'console.error(error.message);',
    'console.info(JSON.stringify(providerResponse));',
    'logger.warn(customerEmail);',
    'process.stderr.write(secret);',
    'console.log(`user=${userId}`);',
    'console.log(',
  ]) assert.equal(scanAddedLines(wrap(line)).length, 1, line);
});

test('scanner does not disclose source and excludes unrelated docs', () => {
  assert.equal(scanAddedLines('+++ b/docs/notes.md\n@@ -1 +1 @@\n+console.log(secret)\n').length, 0);
  const a = scanAddedLines('+++ b/worker/auth.ts\n@@ -9 +9 @@\n+console.log(accountId);\n');
  assert.deepEqual(a, [{ path: 'worker/auth.ts', line: 9, reason: 'SAUCE_GUARD_DYNAMIC_LOG' }]);
  assert.equal(JSON.stringify(a).includes('accountId'), false);
});

test('established PR/push CI job executes Sauce Guard tests and blocks dynamic logs', () => {
  const workflow = read('.github/workflows/ci.yml');
  assert.ok(workflow.includes('node --test test/sauce-guard-egress.check.mjs'));
  assert.ok(workflow.includes('node scripts/verify-sauce-guard-egress.mjs --base='));
  assert.ok(workflow.includes('SAUCE_GUARD_BASE_SHA'));
});

test('detects split sink names, multiline arguments and changes within a logger call', () => {
  for (const text of [
    'console\n  .log(customerId);',
    'console.log(\n  providerResponse\n);',
    'logger.error(\n  privateInput\n);',
  ]) {
    const diff = '+++ b/src/route.ts\n@@ -1,0 +2,1 @@\n+' + text.split('\n')[1] + '\n';
    assert.equal(scanAddedLines(diff, { 'src/route.ts': text }).length, 1, text);
  }
});

test('accepts fixed events in inline conditionals or with comments', () => {
  for (const src of [
    "if (!ready) console.warn('SAUCE_GUARD_BLOCKED'); // fixed",
    "console.error(\n 'SAUCE_GUARD_BLOCKED'\n);",
  ]) {
    const diff = '+++ b/src/status.ts\n@@ -1,0 +1,1 @@\n+' + src.split('\n')[0] + '\n';
    assert.deepEqual(scanAddedLines(diff, { 'src/status.ts': src }), []);
  }
});

test('checks deployed plugin logging, but ignores commented logger text', () => {
  const p = 'plugins/proofmode/src/github-client.js';
  const diff = '+++ b/' + p + '\n@@ -1,0 +1,1 @@\n+console.error(providerBody);\n';
  assert.equal(scanAddedLines(diff, { [p]: 'console.error(providerBody);' }).length, 1);
  assert.deepEqual(scanAddedLines('+++ b/src/feature.ts\n@@ -1,0 +1,1 @@\n+// console.log(secret);\n'), []);
});

test('Sauce Guard blocks structured console output and computed sensitive log sinks', () => {
  const file = 'src/privacy-check.ts';
  const badCalls = [
    'console.dir(providerResponse);',
    'console.table(customerRecords);',
    "console['dir'](providerResponse);",
    "console['table'](customerRecords);",
    'console.trace(error);',
    'console.assert(ok, privateUserId);',
    'console.count(privateUserId);',
    "logger['warn'](customerEmail);",
    'console.dir("SAFE_EVENT");',
  ];
  for (const source of badCalls) {
    const diff = '+++ b/' + file + '\n@@ -1,0 +1,1 @@\n+' + source + '\n';
    assert.equal(scanAddedLines(diff, { [file]: source }).length, 1, source);
  }
  const safe = [
    "console.log('SAUCE_GUARD_EVENT_OK');",
    "console['error']('SAUCE_GUARD_EVENT_FAILED');",
  ];
  for (const source of safe) {
    const diff = '+++ b/' + file + '\n@@ -1,0 +1,1 @@\n+' + source + '\n';
    assert.equal(scanAddedLines(diff, { [file]: source }).length, 0, source);
  }
});


test('rejects logger callbacks and audits deployed browser JavaScript', () => {
  for (const file of ['src/task.ts', 'public/control-room/opaque-session-bootstrap.js']) {
    for (const source of ['operation().catch(console.error);', "operation().then(logger['warn']);"]) {
      const diff = '+++ b/' + file + '\n@@ -1,0 +1,1 @@\n+' + source + '\n';
      assert.equal(scanAddedLines(diff, { [file]: source }).length, 1, source);
    }
  }
  const verifier = read('scripts/verify-sauce-guard-egress.mjs');
  assert.ok(verifier.includes("'api', 'public', 'functions'"));
});


test('merge-group Sauce Guard uses the exact queue base and fails closed', () => {
  const workflow = read('.github/workflows/ci.yml');
  const guard = workflow.split('      - name: Verify founder Sauce Guard skill and logging boundary')[1].split('\n  test:')[0];
  assert.ok(guard.includes('github.event.merge_group.base_sha'));
  assert.ok(guard.includes('elif [ "$EVENT_NAME" = "merge_group" ]; then'));
  assert.ok(guard.includes('SAUCE_GUARD_BASE_SHA="$MERGE_GROUP_BASE_SHA"'));
  assert.ok(guard.includes('git merge-base --is-ancestor "$SAUCE_GUARD_BASE_SHA" "$EXPECTED_HEAD_SHA"'));
});

test('changed controller logs require a fixed level and event with no metadata', () => {
  const file = 'src/controllers/fixture.ts';
  const scan = source => scanAddedLines(
    '+++ b/' + file + '\n@@ -1,0 +1,1 @@\n+' + source + '\n', { [file]: source });
  assert.deepEqual(scan("this.log('info', 'CHECK_COMPLETE');"), []);
  assert.deepEqual(scan("this['log']('warn', 'CHECK_RETRY');"), []);
  for (const source of [
    "this.log('error', message);",
    "this['log']('error', 'CHECK_FAILED', { detail });",
    "this.log(level, 'CHECK_FAILED');",
  ]) assert.deepEqual(scan(source), [{ path: file, line: 1, reason: 'SAUCE_GUARD_DYNAMIC_LOG' }]);
  assert.deepEqual(scanAddedLines(
    '+++ b/' + file + '\n@@ -3,0 +3,1 @@\n+next();\n',
    { [file]: "this.log('error', message);\n\nnext();" },
  ), []);
});

test('scheduled-receipt cf-ray dynamic logs are blocked, including the exact prior exception', () => {
  const file = 'scripts/scheduled-failure-receipt-publish.mjs';
  const scan = (f, source) => scanAddedLines(
    '+++ b/' + f + '\n@@ -1,0 +1,1 @@\n+' + source + '\n', { [f]: source });
  assert.equal(scan(file, 'console.error(`SCHEDULED_FAILURE_RECEIPT_CF_RAY=${failure.cfRay}`);').length, 1);
  for (const [f, source] of [
    [file, 'console.error(`SCHEDULED_FAILURE_RECEIPT_CF_RAY=${failure.cfRay}`);'],
    [file, 'process.stderr.write(`SCHEDULED_FAILURE_RECEIPT_CF_RAY=${failure.cfRay}`);'],
    ['src/other.ts', 'console.error(`SCHEDULED_FAILURE_RECEIPT_CF_RAY=${failure.cfRay}`);'],
    [file, 'console.error(`SCHEDULED_FAILURE_RECEIPT_CF_RAY=${failure.token}`);'],
    [file, 'console.error(`OTHER=${failure.cfRay}`);'],
    [file, 'console.log(`SCHEDULED_FAILURE_RECEIPT_CF_RAY=${failure.cfRay}`);'],
    [file, 'console.error(`SCHEDULED_FAILURE_RECEIPT_CF_RAY=${failure.cfRay}${extra}`);'],
    [file, 'console.error(`SCHEDULED_FAILURE_RECEIPT_CF_RAY=${cfRay}`);'],
  ]) assert.equal(scan(f, source).length, 1, source);
});
