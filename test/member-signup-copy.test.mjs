import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('public member enrollment copy does not promise founder access', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url),'utf8');
  const js = readFileSync(new URL('../public/assets/front-door-auth.js', import.meta.url),'utf8');
  assert.match(html, /id="auth-modal-title">Create your member account/);
  assert.match(html, /data-auth-switch="signup">Create your member account/);
  assert.doesNotMatch(html, /Create your founder account/);
  assert.equal(js.split("'/auth/member/magic-link'").length - 1, 2);
});
