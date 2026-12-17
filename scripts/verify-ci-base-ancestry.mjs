import { spawnSync } from 'node:child_process';
const [base, expected] = process.argv.slice(2);
const sha = value => /^[0-9a-f]{40}$/.test(value ?? '') && value !== '0'.repeat(40);
function fail(code) { console.error(code); process.exit(1); }
function git(...args) { return spawnSync('git', args, { encoding: 'utf8' }); }
if (!sha(base) || !sha(expected)) fail('INVALID_SHA');
const actual = git('rev-parse', 'HEAD');
if (actual.status !== 0 || actual.stdout.trim() !== expected) fail('HEAD_MISMATCH');
if (git('cat-file', '-t', base).stdout.trim() !== 'commit') fail('UNVERIFIED_BASE');
const ancestry = git('merge-base', '--is-ancestor', base, expected);
if (ancestry.status === 1) fail('STALE_BASE: reconcile live base before running CI');
if (ancestry.status !== 0) fail('UNVERIFIED_BASE');
console.log(`BASE_ANCESTRY_VERIFIED base=${base} head=${expected}`);
