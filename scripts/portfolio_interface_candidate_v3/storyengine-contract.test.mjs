import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { before, after, test } from 'node:test';

// Independent comparison revisions, not the authorized release tuple.
// All approvals and event records below are synthetic, local-only fixtures.
const STORY = '12fc6e832e8882bf5063ede5abb09c95d91e9b96';
const FCR = process.env.EXPECTED_COORDINATOR_HEAD_SHA;
const roots = { fcr: process.cwd(), story: resolve('advisory-sources/story') };
const subjects = { fcr: FCR, story: STORY };
const modules = [
  ['fcr', 'src/lib/founderControlDecision.ts', 'f7e67d9e6d2b75b66475f1533b180593fd7f663d'],
  ['fcr', 'src/lib/productBuildDirective.ts', '3b2b2239785ee7da72902a0a3cc7382db8760f7c'],
  ['fcr', 'src/lib/productBuildFederation.ts', '7644d7159dfd8a55c475df7d53d7d00f74331b9c'],
  ['fcr', 'src/ultrathink-core/governedActionAuthorization.ts', 'e0f1fe693c23596b6eb73c8c79207af34b7b70c1'],
  ['story', 'story-engine/lib/productBuildControl.js', '57cf874a6c725f0bfcc766b7d95988e667392cb3'],
  ['story', 'story-engine/lib/securityContext.js', '0a3e94e559b5d05da2f02456dfb2c7aa2dc06e59'],
  ['story', 'story-engine/lib/miniRouter.js', '28808843d162b2be1066b4a53a0f6798fc5e2c0f'],
  ['story', 'story-engine/lib/sqliteTransaction.js', '10b416b87b515e5e0998d7ed3833688c13a663a3'],
  ['story', 'story-engine/models/eventModel.js', '55df0974b3ff4a91ea3e0dfc0e24270e523a3b9b'],
];
const git = (key, ...args) => execFileSync('git', ['-C', roots[key], ...args], { maxBuffer: 1024 * 1024 });
const workspace = mkdtempSync(join(tmpdir(), 'portfolio-story-contract-'));
after(() => rmSync(workspace, { recursive: true, force: true }));
let decision, directive, federation, story;

before(async () => {
  for (const [key, sha] of Object.entries(subjects)) {
    assert.match(sha ?? '', /^[a-f0-9]{40}$/);
    assert.equal(git(key, 'rev-parse', 'HEAD').toString().trim(), sha);
  }
  for (const [key, path, expected] of modules) {
    const data = git(key, 'show', subjects[key] + ':' + path);
    const hash = createHash('sha1').update('blob ' + data.length + '\0').update(data).digest('hex');
    assert.equal(hash, expected, 'reviewed module drift: ' + key + '/' + path);
    const destination = join(workspace, key, path.replace(/\.ts$/, '.js'));
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, path.endsWith('.ts') ? stripTypeScriptTypes(data.toString('utf8'), { mode: 'transform' }) : data);
  }
  writeFileSync(join(workspace, 'package.json'), '{"type":"module"}\n');
  const load = path => import(pathToFileURL(join(workspace, path)).href);
  decision = await load('fcr/src/lib/founderControlDecision.js');
  directive = await load('fcr/src/lib/productBuildDirective.js');
  federation = await load('fcr/src/lib/productBuildFederation.js');
  story = await load('story/story-engine/lib/productBuildControl.js');
});

function fixture() {
  const proposal = { proposalId: 'synthetic-only', proposalHash: 'a'.repeat(64), projectSlug: 'l99',
    actionType: 'build-product-control-room-loop', expectedHeadSha: STORY, capabilityPlanHash: 'b'.repeat(64) };
  return directive.createProductBuildDirective({
    directiveId: 'local-advisory-test', proposal,
    founderDecision: decision.createFounderControlDecision({ proposal, surface: 'fcr', decision: 'approved' }),
    productControlRoomId: 'storyengine-control-room', repository: 'jussray/StoryEngine',
    objective: 'Synthetic local test', allowedCapabilities: ['founder-control-room-federation'],
    allowedMutationScope: ['control-room:event-log'], requiredProof: ['node-test', 'playwright'],
    stopConditions: ['one-local-event'], rollback: 'Discard temporary database fixture',
  });
}

function withDb(work) {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE events (id INTEGER PRIMARY KEY, workspace_id TEXT, mode TEXT, event_type TEXT, payload TEXT, duration_ms INTEGER, rollback INTEGER, created_at INTEGER)');
    return work(db);
  } finally { db.close(); }
}
const identity = { service: 'l99-story-engine', release_sha: STORY, runtime_mode: 'test',
  state_backend: 'sqlite', persistence_contract: 'memory-test-only', started_at: '2026-12-12T00:00:00.000Z' };

test('real FCR directive and StoryEngine actuator agree; replay is locally idempotent', () => withDb(db => {
  const input = fixture();
  assert.deepEqual(directive.validateProductBuildDirective(input), []);
  assert.deepEqual(story.validateProductBuildDirective(input, { expectedHeadSha: STORY }), []);
  assert.equal(story.productBuildDirectiveHash(input), input.directiveHash);
  const first = story.executeProductBuildDirective(db, input, { expectedHeadSha: STORY });
  const replay = story.executeProductBuildDirective(db, input, { expectedHeadSha: STORY });
  assert.deepEqual(replay, first);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n, 1);
  assert.deepEqual(directive.validateProductBuildReceipt(first, input), []);
  const result = federation.reconcileStoryEngineProductBuild({ directive: input, receipt: first,
    runtimeIdentityBefore: identity, runtimeIdentityAfter: identity });
  assert.equal(result.receiptVerified, true);
  assert.equal(result.outcomeVerified, false);
  assert.equal(result.mergePerformed, false);
  assert.equal(result.deployPerformed, false);
  assert.equal(result.providerMutationPerformed, false);
}));

test('wrong head, mutated directive and scope escalation cannot write the local event', () => withDb(db => {
  const input = fixture();
  assert.throws(() => story.executeProductBuildDirective(db, input, { expectedHeadSha: 'c'.repeat(40) }));
  assert.throws(() => story.executeProductBuildDirective(db, { ...input, objective: 'changed' }, { expectedHeadSha: STORY }));
  assert.throws(() => story.executeProductBuildDirective(db, { ...input, allowedMutationScope: ['different-scope'] }, { expectedHeadSha: STORY }));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n, 0);
}));

test('FCR refuses reconciliation after runtime change or receipt authority escalation', () => withDb(db => {
  const input = fixture();
  const receipt = story.executeProductBuildDirective(db, input, { expectedHeadSha: STORY });
  const args = { directive: input, receipt, runtimeIdentityBefore: identity, runtimeIdentityAfter: identity };
  assert.throws(() => federation.reconcileStoryEngineProductBuild({ ...args,
    runtimeIdentityAfter: { ...identity, release_sha: 'd'.repeat(40) } }));
  assert.throws(() => federation.reconcileStoryEngineProductBuild({ ...args,
    receipt: { ...receipt, deployPerformed: true } }));
}));
