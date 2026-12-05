import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLiveRequest, markerSha, classifyLiveObservation } from '../scripts/urlfix-live-guard.mjs';
const publicDns = async () => [{address:'93.184.216.34',family:4}];
const privateDns = async () => [{address:'127.0.0.1',family:4}];
const sha = 'a'.repeat(40);
test('only first-party HTTPS reads on public DNS pass', async () => {
  assert.equal(await checkLiveRequest('https://sekretbip.net/','GET',publicDns),true);
  for (const url of ['https://other.example/','http://sekretbip.net/','https://user@sekretbip.net/','https://sekretbip.net:444/']) {
    assert.equal(await checkLiveRequest(url,'GET',publicDns),false);
  }
  assert.equal(await checkLiveRequest('https://sekretbip.net/','POST',publicDns),false);
  assert.equal(await checkLiveRequest('https://sekretbip.net/','GET',privateDns),false);
});
test('invalid marker values are never persisted and drift cannot promote proof', () => {
  assert.equal(markerSha('untrusted text'),null);
  const input={expected:sha,pages:sha,worker:sha,blocked:false,passed:true};
  assert.equal(classifyLiveObservation(input),'NOT_REPRODUCED');
  assert.equal(classifyLiveObservation({...input,worker:null}),'BLOCKED_RUNTIME_DRIFT');
  assert.equal(classifyLiveObservation({...input,blocked:true}),'BLOCKED_DESTINATION_GUARD');
  assert.equal(classifyLiveObservation({...input,passed:false}),'OBSERVED');
});
