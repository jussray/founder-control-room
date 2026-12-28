import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyProbe, probeProofAccess, hasBlocker, PROOF_URLS, describeProofResponse } from '../scripts/verify-worker-proof-access.mjs';

test('401 and 403 are explicit proof access blockers', () => {
  for (const status of [401, 403]) assert.equal(classifyProbe(status, ''), 'BLOCKED_ACCESS');
});
test('redirects are blocked without following authentication targets', () => {
  for (const status of [301, 302, 307, 308]) assert.equal(classifyProbe(status, ''), 'BLOCKED_REDIRECT');
});
test('successful response must identify canonical service', () => {
  assert.equal(classifyProbe(200, ''), 'BLOCKED_IDENTITY');
  assert.equal(classifyProbe(200, 'other'), 'BLOCKED_IDENTITY');
  assert.equal(classifyProbe(200, 'founder-control-room'), 'REACHABLE');
});
test('non-access outages are not proof and retain the existing recovery path', () => {
  for (const status of [0, 404, 429, 500, 503]) assert.equal(classifyProbe(status, ''), 'UNVERIFIED');
  assert.equal(hasBlocker([{ state: 'UNVERIFIED' }]), false);
});
test('any explicit denial blocks the entire release preflight', () => {
  assert.equal(hasBlocker([{ state: 'REACHABLE' }, { state: 'BLOCKED_ACCESS' }]), true);
});
test('probes exact origins, never follows redirects or forwards credentials', async () => {
  const calls = [];
  const results = await probeProofAccess(async (url, options) => {
    calls.push([url, options]);
    return new Response(null, { status: 403 });
  });
  assert.deepEqual(calls.map(c => c[0]), PROOF_URLS);
  assert.ok(calls.every(([, options]) => options.redirect === 'manual' && !options.headers && options.method === 'GET'));
  assert.ok(results.every(r => r.state === 'BLOCKED_ACCESS'));
});
test('transport exceptions yield redacted unknown observations', async () => {
  const results = await probeProofAccess(async () => { throw new Error('synthetic-sensitive-message'); });
  assert.ok(results.every(r => r.status === 0 && r.state === 'UNVERIFIED'));
  assert.ok(!JSON.stringify(results).includes('synthetic-sensitive-message'));
});

test('proof diagnostic distinguishes canonical response and edge challenge without raw identifiers', async () => {
  const results = await probeProofAccess(async url => new Response(null, {status: url.endsWith('/health') ? 200 : 403,
    headers: {'x-founder-control-room-service': url.endsWith('/health') ? 'founder-control-room' : 'unexpected-secret-marker',
      'content-type': url.endsWith('/health') ? 'application/json; charset=utf-8' : 'text/html',
      'cf-ray':'raw-ray-marker', 'cf-mitigated':'challenge', 'set-cookie':'private-token'}
  }));
  assert.equal(results[0].state, 'REACHABLE');
  assert.equal(results[1].state, 'BLOCKED_ACCESS');
  assert.equal(hasBlocker(results), true);
  assert.deepEqual(results[1].diagnostic, {serviceIdentity:'other', contentFamily:'html',
    edgeRequestMarkerPresent:true, edgeMitigation:'challenge', redirectClass:'absent'});
  assert.doesNotMatch(JSON.stringify(results), /raw-ray-marker|unexpected-secret-marker|private-token/);
});
test('redirect categories do not expose location path, query, hash or credential values', () => {
  const url = PROOF_URLS[0];
  for (const [location,kind] of [
    ['https://example.cloudflareaccess.com/cdn-cgi/access/login?secret=private-value','access_login_host'],
    ['/login?secret=private-value','same_origin'],
    ['https://other.example/private-value#fragment','other_origin'],
    ['javascript:private-value','other_scheme'],
    ['http://[private-value','invalid'],
  ]) {
    const diagnostic=describeProofResponse(new Headers({location}),url);
    assert.equal(diagnostic.redirectClass,kind);
    assert.doesNotMatch(JSON.stringify(diagnostic), /private-value|secret|example/);
  }
});
test('proof response identity failure retained and arbitrary MIME/mitigation values redacted', async () => {
  const result=await probeProofAccess(async()=>new Response(null,{status:200,headers:{'content-type':'application/private-value','cf-mitigated':'private-value'}}));
  assert.ok(result.every(x=>x.state==='BLOCKED_IDENTITY'&&x.diagnostic.contentFamily==='other'&&x.diagnostic.edgeMitigation==='other'));
  assert.doesNotMatch(JSON.stringify(result),/private-value/);
});

test('observed 403 remains a hard blocker if unread response stream disposal rejects', async () => {
  let pulls = 0;
  let cancellations = 0;
  const result = await probeProofAccess(async () => new Response(new ReadableStream({
    pull() { pulls++; },
    cancel() { cancellations++; throw new Error('synthetic-private-cleanup-value'); },
  }, { highWaterMark: 0 }), {
    status: 403,
    headers: { 'content-type': 'text/html', 'cf-ray': 'synthetic-private-ray' },
  }));
  assert.equal(cancellations, PROOF_URLS.length);
  assert.equal(pulls, 0);
  assert.ok(result.every(x => x.status === 403 && x.state === 'BLOCKED_ACCESS'));
  assert.equal(hasBlocker(result), true);
  assert.ok(result.every(x => x.diagnostic.contentFamily === 'html' && x.diagnostic.edgeRequestMarkerPresent));
  assert.doesNotMatch(JSON.stringify(result), /synthetic-private-cleanup-value|synthetic-private-ray/);
});

test('synchronous cleanup exception preserves each observed status and its existing gate classification', async () => {
  const fixtures = [
    { status: 302, expected: 'BLOCKED_REDIRECT', headers: { location: '/login?opaque=synthetic-private-target' } },
    { status: 200, expected: 'BLOCKED_IDENTITY', headers: { 'x-founder-control-room-service': 'synthetic-private-service' } },
    { status: 200, expected: 'REACHABLE', headers: { 'x-founder-control-room-service': 'founder-control-room' } },
  ];
  let cancellations = 0;
  let pulls = 0;
  const result = await probeProofAccess(async url => {
    const fixture = fixtures[PROOF_URLS.indexOf(url)];
    const response = new Response(new ReadableStream({ pull() { pulls++; } }, { highWaterMark: 0 }), fixture);
    Object.defineProperty(response.body, 'cancel', { value() {
      cancellations++;
      throw new Error('synthetic-private-cleanup-value');
    } });
    return response;
  });
  assert.equal(cancellations, fixtures.length);
  assert.equal(pulls, 0);
  assert.deepEqual(result.map(x => [x.status, x.state]), fixtures.map(x => [x.status, x.expected]));
  assert.equal(hasBlocker(result), true);
  assert.equal(result[0].diagnostic.redirectClass, 'same_origin');
  assert.equal(result[1].diagnostic.serviceIdentity, 'other');
  assert.equal(result[2].diagnostic.serviceIdentity, 'canonical');
  assert.doesNotMatch(JSON.stringify(result), /synthetic-private-/);
});
