import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {findMissingLocalPaths} from '../scripts/verify-ai-skills-readme-paths.mjs';

function withRepo(fn) {
  const root = mkdtempSync(join(tmpdir(), 'ai-readme-path-'));
  try {
    mkdirSync(join(root, '.ai-skills', 'skills'), {recursive: true});
    mkdirSync(join(root, '.ai-skills', 'gpts'), {recursive: true});
    mkdirSync(join(root, 'src', 'lib'), {recursive: true});
    writeFileSync(join(root, '.ai-skills', 'skills', 'good.md'), 'ok');
    writeFileSync(join(root, 'src', 'lib', 'file.ts'), 'ok');
    fn(root);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
}

test('accepts local links, relative backticks, root paths and directories', () => withRepo(root => {
  const readme = '[Good](skills/good.md) `skills/good.md` `skills/` `gpts/` `src/lib/file.ts` `.ai-skills/`';
  assert.deepEqual(findMissingLocalPaths(readme, root), []);
}));

test('fails a missing backticked file and a missing markdown link', () => withRepo(root => {
  const missing = findMissingLocalPaths('`minimal-token-operating-protocol.md` [Bad](skills/missing.md)', root);
  assert.deepEqual(missing, ['minimal-token-operating-protocol.md', 'skills/missing.md']);
}));

test('rejects missing directory paths and legacy inline paths', () => withRepo(root => {
  assert.deepEqual(findMissingLocalPaths('`cross-platform/` `perplexity-skills/`', root), ['cross-platform/', 'perplexity-skills/']);
}));

test('does not treat commands, external canonical links, packages or fenced examples as local paths', () => withRepo(root => {
  const readme = [
    '`/truth` `save_custom_skill` `juss/portable-control-input@v1`',
    '[Canonical](https://github.com/jussray/founder-control-room/blob/main/.ai-skills/skills/other.md)',
    '```text',
    '`not-an-existing-file.md`',
    '```',
  ].join('\n');
  assert.deepEqual(findMissingLocalPaths(readme, root), []);
}));

test('fails closed on path traversal outside the repository', () => withRepo(root => {
  assert.deepEqual(findMissingLocalPaths('[Outside](../../forbidden.md)', root), ['../../forbidden.md']);
}));

test('PR workflow checks out and verifies the exact candidate head SHA', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ai-skills-readme-paths.yml', import.meta.url), 'utf8');
  assert.match(workflow, /EXPECTED_HEAD_SHA: \$\{\{ github\.event\.pull_request\.head\.sha \|\| github\.sha \}\}/);
  assert.match(workflow, /ref: \$\{\{ env\.EXPECTED_HEAD_SHA \}\}/);
  assert.match(workflow, /git rev-parse HEAD/);
});

test('required verify:ai-skills contract enforces README path validity', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(pkg.scripts['verify:ai-skills'], /node scripts\/verify-ai-skills-readme-paths\.mjs/);
});

import { operatorContractFailures } from '../scripts/verify-ai-skills.mjs';

const headings = ['Who', 'What', 'Where', 'When', 'Why', 'How'];
const validOperator = ['# founder-control-room-operator', '## 5W1H operating contract', ...headings.map(x => `- **${x}** — required context`), '`ANSWERED` `AUTHORIZED_LOOKUP` `SAFE_DEFAULT` `FOUNDER_GATE` `BLOCKED`', 'Do not repeat resolved questions', 'no unattended monitoring', 'self-approve'].join('\n');
const validAgents = 'Read `.agents/skills/founder-control-room-operator/SKILL.md` before work.';

test('accepts the explicit operator contract and AGENTS activation', () => {
  assert.deepEqual(operatorContractFailures(validOperator, validAgents), []);
});
test('rejects removal of any 5W1H dimension', () => {
  for (const dimension of headings) assert.ok(operatorContractFailures(validOperator.replace(`- **${dimension}**`, '- removed'), validAgents).some(x => x.includes(dimension)));
});
test('rejects removal of the operator activation or decision boundary', () => {
  assert.ok(operatorContractFailures(validOperator, '').length > 0);
  for (const marker of ['ANSWERED','AUTHORIZED_LOOKUP','SAFE_DEFAULT','FOUNDER_GATE','BLOCKED']) assert.ok(operatorContractFailures(validOperator.replace(`\`${marker}\``, ''), validAgents).some(x => x.includes(marker)));
});
test('rejects loss of bounded continuation and self-approval restrictions', () => {
  for (const phrase of ['Do not repeat resolved questions','no unattended monitoring','self-approve']) assert.ok(operatorContractFailures(validOperator.replace(phrase,''),validAgents).some(x => x.includes(phrase)));
});

import {spawnSync} from 'node:child_process';

function invokeLegacyVerifier(fail) {
  const root = mkdtempSync(join(tmpdir(), 'ai-skills-legacy-cli-'));
  try {
    writeFileSync(join(root, 'verify-ai-skills.mjs'), readFileSync(new URL('../scripts/verify-ai-skills.mjs', import.meta.url)));
    writeFileSync(join(root, 'verify-ai-skill-contract.mjs'), `import { operatorContractFailures } from './verify-ai-skills.mjs';\nif (typeof operatorContractFailures !== 'function') throw new Error('Missing export');\nif (process.env.TEST_FAIL === '1') throw new Error('test verification failure');\nconsole.log('fixture verifier executed');\n`);
    return spawnSync(process.execPath, ['verify-ai-skills.mjs'], {cwd:root, encoding:'utf8', timeout:5000, env:{...process.env, TEST_FAIL:fail?'1':'0'}});
  } finally {
    rmSync(root, {recursive:true, force:true});
  }
}

test('legacy CLI completes the canonical verifier without a circular module wait', () => {
  const result = invokeLegacyVerifier(false);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /fixture verifier executed/);
});
test('legacy CLI propagates canonical verifier failure', () => {
  const result = invokeLegacyVerifier(true);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /test verification failure/);
});
