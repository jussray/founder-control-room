import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeChecks, mergeEvidence, gh, isMissingRef, assertCatalogDelivery, deliverEvidence } from '../juss-and-co-status-sync.mjs';

test('summarizeChecks classifies runs', () => {
  assert.equal(summarizeChecks([]), 'no checks');
  assert.equal(summarizeChecks([{ conclusion: 'success' }, { conclusion: 'skipped' }, { conclusion: 'neutral' }]), 'green');
  assert.equal(summarizeChecks([{ conclusion: 'success' }, { conclusion: 'failure' }, { conclusion: 'timed_out' }]), 'red (2 failing)');
  assert.equal(summarizeChecks([{ conclusion: null, status: 'in_progress' }, { conclusion: 'success' }]), 'running');
});

test('mergeEvidence never touches founder-declared fields and reports change', () => {
  const current = { generatedAt: '2026-01-01T00:00:00Z', worlds: [{ name: 'A', repo: 'x/a', st: 'live', label: 'Live', contact: { email: '[E]' }, evidence: {} }, { name: 'B', repo: 'x/b', st: 'soon', label: 'Opening soon', evidence: { mainSha: 'old' } }] };
  const { next, changed } = mergeEvidence(current, { A: { mainSha: 'abc', ci: 'green' } }, new Date('2026-09-30T00:00:00Z'));
  assert.equal(changed, true);
  assert.equal(next.generatedAt, '2026-09-30T00:00:00.000Z');
  assert.deepEqual(next.worlds[0].evidence, { mainSha: 'abc', ci: 'green' });
  assert.equal(next.worlds[0].st, 'live'); assert.equal(next.worlds[0].label, 'Live'); assert.deepEqual(next.worlds[0].contact, { email: '[E]' });
  assert.deepEqual(next.worlds[1].evidence, { mainSha: 'old' });
  const again = mergeEvidence(next, { A: { mainSha: 'abc', ci: 'green' } });
  assert.equal(again.changed, false);
  assert.equal(again.next.generatedAt, next.generatedAt);
});

test('summarizeChecks does not falsely certify incomplete CI as green', () => {
  assert.equal(summarizeChecks([{ conclusion: 'skipped' }, { conclusion: 'neutral' }]), 'unverified');
  assert.equal(summarizeChecks([{ conclusion: null, status: 'completed' }]), 'unverified');
  assert.equal(summarizeChecks([{ conclusion: 'success' }], 2), 'incomplete');
  assert.equal(summarizeChecks([{ conclusion: 'startup_failure' }]), 'red (1 failing)');
  assert.equal(summarizeChecks([{ conclusion: 'success' }, { status: 'queued' }]), 'running');
});

test('mergeEvidence preserves display, carriers, and other portfolio metadata', () => {
  const current = { generatedAt: '2026-01-01T00:00:00Z', worlds: [{
    name: 'Se\u2019kret Bip', repo: 'jussray/Sekret-Bip', st: 'soon', label: 'Opening soon',
    display: { group: 'People & belonging' },
    carriers: [{ platform: 'github', ref: 'jussray/Sekret-Bip' }],
    founderNote: 'preserve this',
    evidence: {},
  }] };
  const { next, changed } = mergeEvidence(current, { 'Se\u2019kret Bip': { mainSha: 'abc' } });
  assert.equal(changed, true);
  assert.deepEqual(next.worlds[0].display, current.worlds[0].display);
  assert.deepEqual(next.worlds[0].carriers, current.worlds[0].carriers);
  assert.equal(next.worlds[0].founderNote, 'preserve this');
  assert.equal(next.worlds[0].st, 'soon');
  assert.deepEqual(next.worlds[0].evidence, { mainSha: 'abc' });
});

test('GitHub status sync retries explicit temporary read failures with bounded backoff', async () => {
  const calls = [], waits = [], statuses = [502, 503, 200];
  const result = await gh('/repos/test/repo', 'fixture', {}, {
    fetchImpl: async (url, init) => {
      calls.push(init.method || 'GET');
      const status = statuses.shift();
      return new Response(JSON.stringify({ ok: status === 200 }), { status });
    },
    sleep: async ms => { waits.push(ms); },
  });
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(calls, ['GET', 'GET', 'GET']);
  assert.deepEqual(waits, [250, 500]);
});

test('GitHub status sync never retries writes, credentials, or exhausted reads', async () => {
  for (const [method, status, expected] of [['PUT', 502, 1], ['POST', 503, 1], ['GET', 401, 1], ['GET', 403, 1], ['GET', 429, 1], ['GET', 404, 1], ['GET', 504, 3]]) {
    let count = 0;
    await assert.rejects(gh('/repos/test/repo', 'fixture', { method }, {
      fetchImpl: async () => { count++; return new Response('sensitive fixture', { status }); },
      sleep: async () => {},
    }), error => error.status === status && !error.message.includes('sensitive fixture'));
    assert.equal(count, expected, method + ' ' + status);
  }
});

test('an ambiguous network failure never replays a write', async () => {
  let count = 0;
  await assert.rejects(gh('/repos/test/repo', 'fixture', { method: 'POST' }, {
    fetchImpl: async () => { count++; throw new Error('network'); },
    sleep: async () => {},
  }), /network/);
  assert.equal(count, 1);
});

test('branch creation is allowed only after a confirmed 404', () => {
  assert.equal(isMissingRef({ status: 404 }), true);
  for (const status of [401, 403, 429, 502, 503, 504, undefined]) {
    assert.equal(isMissingRef({ status }), false);
  }
});

test('status delivery rejects main catalog movement and branch metadata drift', () => {
  const original = {generatedAt:'old', worlds:[{name:'Bip', repo:'x/bip', label:'Preview', evidence:{ci:'red'}}]};
  const sha = 'a'.repeat(40);
  assert.doesNotThrow(()=>assertCatalogDelivery(sha,sha,original,{...original,generatedAt:'new',worlds:[{...original.worlds[0],evidence:{ci:'green'}}]}));
  assert.throws(()=>assertCatalogDelivery(sha,'b'.repeat(40),original,original),/STATUS_SYNC_MAIN_CATALOG_MOVED/);
  for(const branch of [{...original,worlds:[]},{...original,worlds:[{...original.worlds[0],label:'Live'}]},{...original,other:'changed'}]) assert.throws(()=>assertCatalogDelivery(sha,sha,original,branch),/STATUS_SYNC_BRANCH_CATALOG_DRIFT/);
});

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('failed read invalidates stale green in receipt-only CLI', () => {
  const fixture = "globalThis.fetch = async url => {" +
    "if (url.endsWith('/contents/site/data/worlds.json')) return new Response(JSON.stringify({content:Buffer.from(JSON.stringify({worlds:[{name:'Bip',repo:'test/bip',label:'Preview',evidence:{mainSha:'old',ci:'green',observedAt:'old'}}]})).toString('base64')}));" +
    "return new Response('private fixture', {status:403});};";
  const out = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(fixture), fileURLToPath(new URL('../juss-and-co-status-sync.mjs', import.meta.url))], {
    encoding: 'utf8',
    env: {...process.env, GITHUB_TOKEN:'fixture', JUSS_AND_CO_SYNC_TOKEN:'', SYNC_OUT:'', SYNC_TARGET_REPO:'test/site'},
  });
  assert.equal(out.status, 0, out.stderr);
  const start = out.stdout.indexOf('{\n');
  assert.notEqual(start, -1, out.stdout);
  const receipt = JSON.parse(out.stdout.slice(start));
  assert.deepEqual(receipt.proof_scope, {
    source: 'github_observed_checks_only',
    required_policy_verified: false,
    deployments_verified: false,
    runtime_verified: false,
    merge_authorized: false,
    deploy_authorized: false,
  });
  assert.equal(receipt.worlds[0].evidence.ci, 'unverified');
  assert.equal(receipt.worlds[0].evidence.observationStatus, 'failed');
  assert.equal(receipt.worlds[0].evidence.mainSha, 'old');
  assert.equal(receipt.worlds[0].label, 'Preview');
  assert.ok(!out.stdout.includes('private fixture'));
});

test('attack: malformed provider count cannot certify green', () => {
  for (const count of [null, -1, '1', 0, NaN]) {
    assert.notEqual(summarizeChecks([{conclusion:'success'}], count), 'green');
  }
});

test('attack: head rollover invalidates observation', async () => {
  const { observeRepo } = await import('../juss-and-co-status-sync.mjs');
  const a='a'.repeat(40), b='b'.repeat(40);
  let reads=0;
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async url => {
    const path=new URL(url).pathname;
    let data;
    if(path==='/repos/test/bip') data={default_branch:'main'};
    else if(path.endsWith('/commits/main')) data={sha:++reads===1?a:b,commit:{committer:{date:'2026-12-06'}}};
    else if(path.endsWith('/pulls')) data=[];
    else if(path.endsWith('/check-runs')) data={check_runs:[{conclusion:'success'}],total_count:1};
    else throw Error('unexpected fixture path');
    return new Response(JSON.stringify(data),{status:200});
  };
  try {
    await assert.rejects(observeRepo('test/bip','fixture'), /STATUS_SYNC_SOURCE_HEAD_MOVED/);
    assert.equal(reads,2);
  } finally { globalThis.fetch=originalFetch; }
});


test('review endpoint failures prevent all destination writes', async () => {
  for (const status of [403, 410]) {
    const calls = [];
    await assert.rejects(deliverEvidence({ target: 'owner/site', syncToken: 'fixture', observationSha: 'a'.repeat(40), current: {worlds: []}, next: {worlds: []}, request: async (path, token, init) => {
      calls.push([init?.method ?? 'GET', path]);
      if (path.endsWith('/repos/owner/site')) return { full_name: 'owner/site', default_branch: 'main' };
      throw Object.assign(new Error('review unavailable'), {status});
    }}), error => error.status === status);
    assert.deepEqual(calls, [['GET','/repos/owner/site'],['GET','/repos/owner/site/pulls?state=open&head=owner%3Afcr%2Fstatus-sync']]);
  }
});

test('timestamp-only refresh remains in the receipt but does not make a delivery candidate', () => {
  const before = {generatedAt:'initial', worlds:[{name:'A',evidence:{mainSha:'same',ci:'green',observedAt:'old'}}]};
  const latest = {A:{mainSha:'same',ci:'green',observedAt:'new'}};
  assert.equal(mergeEvidence(before,latest).next.worlds[0].evidence.observedAt,'new');
  assert.deepEqual(mergeEvidence(before,latest,new Date(),{publish:true}),{next:before,changed:false});
  assert.equal(mergeEvidence(before,{A:{ci:'unverified'}},new Date(),{publish:true}).changed,true);
});

function deliveryFixture({ exists = true, reviewed = true, alreadyStaged = false, mainMoved = false } = {}) {
  const calls = [], mainBlob = 'a'.repeat(40), baseSha='b'.repeat(40), branchSha='c'.repeat(40);
  const repo = 'owner/site', branch = 'fcr/status-sync';
  const source = {worlds:[{name:'A',label:'Preview',evidence:{ci:'red',observedAt:'old'}}]};
  const next = {worlds:[{name:'A',label:'Preview',evidence:{ci:'green',observedAt:'new'}}]};
  const pending = alreadyStaged ? {worlds:[{...next.worlds[0],evidence:{ci:'green',observedAt:'pending'}}]} : source;
  const file = (source, sha) => ({sha,content:Buffer.from(JSON.stringify(source)).toString('base64')});
  return {calls, input:{target:repo,syncToken:'fixture',observationSha:mainBlob,current:source,next,request:async (path, token, init) => {
    const method = init?.method ?? 'GET';
    calls.push([method,path]);
    if(method!=='GET')return {};
    if(path===`/repos/${repo}`)return {full_name:repo,default_branch:'main'};
    if(path.includes('/pulls?'))return reviewed ? [{head:{ref:branch},base:{ref:'main'}}] : [];
    if(path.endsWith('/git/ref/heads/main'))return {object:{sha:baseSha}};
    if(path.endsWith('/git/ref/heads/'+branch)) {
      if(!exists)throw Object.assign(new Error('missing ref'),{status:404});
      return {object:{sha:branchSha}};
    }
    if(path.endsWith('?ref=main'))return file(source,mainMoved?'d'.repeat(40):mainBlob);
    return file(pending,exists?'e'.repeat(40):mainBlob);
  }}};
}

test('existing review with identical evidence never gets a redundant commit', async () => {
  const {calls,input}=deliveryFixture({alreadyStaged:true});
  assert.match(await deliverEvidence(input),/no writes/);
  assert.ok(calls.every(([method])=>method==='GET'));
});

test('actual change starts its scoped review only after preflight and case binding', async () => {
  const {calls,input}=deliveryFixture({exists:false,reviewed:false});
  assert.equal(await deliverEvidence(input),'opened review PR');
  const writes=calls.filter(([method])=>method!=='GET');
  assert.deepEqual(writes,[
    ['POST','/repos/owner/site/git/refs'],
    ['PUT','/repos/owner/site/contents/site/data/worlds.json'],
    ['POST','/repos/owner/site/pulls'],
  ]);
  assert.ok(calls.findIndex(([,path])=>path.includes('/pulls?')) < calls.findIndex(([method])=>method!=='GET'));
});

test('moved main catalog does not leave a newly created branch', async () => {
  const {calls,input}=deliveryFixture({exists:false,reviewed:false,mainMoved:true});
  await assert.rejects(deliverEvidence(input),/STATUS_SYNC_MAIN_CATALOG_MOVED/);
  assert.ok(calls.every(([method])=>method==='GET'));
});
