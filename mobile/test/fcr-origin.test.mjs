import test from 'node:test';
import assert from 'node:assert/strict';
import { requireFcrOrigin } from '../src/fcr-origin.mjs';

test('accept only the two FCR production origins, with optional trailing slash', () => {
  assert.equal(requireFcrOrigin('https://foundercontrolroom.org/'), 'https://foundercontrolroom.org');
  assert.equal(requireFcrOrigin('https://api.foundercontrolroom.org'), 'https://api.foundercontrolroom.org');
});
test('reject insecure, unrelated or path-bearing origins before sending a bearer token', () => {
  for (const value of ['', 'http://foundercontrolroom.org', 'https://example.org', 'https://chief.jussco.company', 'https://api.foundercontrolroom.org.evil.example', 'https://evil.example@api.foundercontrolroom.org', 'https://api.foundercontrolroom.org:8443', 'https://api.foundercontrolroom.org/path', 'https://api.foundercontrolroom.org?x=1', 'https://api.foundercontrolroom.org#x']) {
    assert.throws(() => requireFcrOrigin(value), /Unapproved FCR API origin/);
  }
});
