import test from 'node:test';
import assert from 'node:assert/strict';
import { targets, probe, advance, classifyScreen, approvedReference } from './public-site-watch.mjs';
const chief = targets.find(t => t.id === 'chief');
const response = (status, headers = {}) => new Response(null, { status, headers });
const sample = (code, detail = '') => ({ code, detail });
test('only named HTTPS public doors are configured', () => {
  assert.equal(chief.url, 'https://chief.jussco.company/');
  assert.equal(targets.find(t => t.id === 'promptos').url, 'https://promptos.jussco.company/');
  assert.ok(targets.every(t => new URL(t.url).protocol === 'https:'));
});
test('GET is anonymous; redirects are never followed or logged with query secrets', async () => {
  const row = await probe(chief, async (url, opts) => {
    assert.equal(url, chief.url); assert.equal(opts.method, 'GET');
    assert.equal(opts.redirect, 'manual'); assert.equal(opts.credentials, 'omit');
    return response(302, { location: 'https://foundercontrolroom.org/?token=private' });
  });
  assert.equal(row.routing.code, 'UNEXPECTED_REDIRECT');
  assert.equal(row.routing.detail, 'https://foundercontrolroom.org/');
  assert.equal(row.availability.code, 'REACHABLE');
});
test('access challenge is uncertain, not an outage or a successful screen', async () => {
  const row = await probe(chief, async () => response(403, { 'cf-mitigated': 'challenge' }));
  assert.equal(row.availability.code, 'ACCESS_UNCERTAIN');
  assert.equal(row.routing.code, 'ROUTING_UNCERTAIN');
});
test('404, 503 and network errors are distinct observations', async () => {
  assert.equal((await probe(chief, async () => response(404))).availability.code, 'HTTP_FAILURE');
  assert.equal((await probe(chief, async () => response(503))).availability.detail, '503');
  assert.equal((await probe(chief, async () => { throw Error('secret'); })).availability.code, 'TRANSPORT_UNCERTAIN');
});
test('two consecutive observations alert once; stable failure does not repeat; recovery alerts', () => {
  let r = advance(undefined, sample('REACHABLE'), 't1', 'REACHABLE'); assert.equal(r.alert, null);
  r = advance(r.state, sample('HTTP_FAILURE', '503'), 't2', 'REACHABLE'); assert.equal(r.alert, null);
  r = advance(r.state, sample('HTTP_FAILURE', '503'), 't3', 'REACHABLE'); assert.equal(r.alert.kind, 'CHANGE');
  r = advance(r.state, sample('HTTP_FAILURE', '503'), 't4', 'REACHABLE'); assert.equal(r.alert, null);
  r = advance(r.state, sample('REACHABLE'), 't5', 'REACHABLE'); assert.equal(r.alert, null);
  r = advance(r.state, sample('REACHABLE'), 't6', 'REACHABLE'); assert.equal(r.alert.kind, 'RECOVERY');
});
test('interrupted failure does not become a confirmed incident', () => {
  let r = advance(undefined, sample('REACHABLE'), 't1', 'REACHABLE');
  r = advance(r.state, sample('HTTP_FAILURE', '503'), 't2', 'REACHABLE');
  r = advance(r.state, sample('REACHABLE'), 't3', 'REACHABLE');
  r = advance(r.state, sample('HTTP_FAILURE', '503'), 't4', 'REACHABLE'); assert.equal(r.alert, null);
});
test('unapproved baseline and incomplete capture cannot pass', () => {
  assert.equal(approvedReference(null), false);
  assert.equal(approvedReference({ sha256: 'a'.repeat(64), approval: '', file: 'chief.png' }), false);
  assert.equal(classifyScreen(null, null).code, 'BASELINE_MISSING');
  assert.equal(classifyScreen({sha256: 'a'.repeat(64)}, {complete:false}).code, 'SCREEN_UNCERTAIN');
  assert.equal(classifyScreen({sha256: 'a'.repeat(64)}, {complete:true, fraction:0.03}).code, 'SCREEN_DRIFT');
  assert.equal(classifyScreen({sha256: 'a'.repeat(64)}, {complete:true, fraction:0.001}).code, 'SCREEN_MATCH');
});
test('state and evidence persist across independent executions without repeated alerts', async () => {
  const { mkdtemp, readFile, stat, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { run } = await import('./public-site-watch.mjs');
  const dir=await mkdtemp(join(tmpdir(),'public-watch-'));
  try {
    const options={fetcher:async()=>response(503)};
    assert.deepEqual(await run(dir,['chief'],options),[]);
    const alerts=await run(dir,['chief'],options);
    assert.equal(alerts.find(a=>a.facet==='availability').after.code,'HTTP_FAILURE');
    assert.equal(alerts.find(a=>a.facet==='screen').after.code,'BASELINE_MISSING');
    assert.ok((await readFile(alerts[0].evidence,'utf8')).includes(chief.url));
    assert.equal((await stat(alerts[0].evidence)).mode&0o077,0);
    assert.deepEqual(await run(dir,['chief'],options),[]);
  } finally {await rm(dir,{recursive:true,force:true});}
});
