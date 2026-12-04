import assert from 'node:assert/strict';
import test from 'node:test';
import { checkGoogleHandoff, isVerifiedHandoff } from './verify-fcr-google-handoff.mjs';

const expected = 'a'.repeat(40);
const source = 'b'.repeat(40);
const provider = 'https://oojzfmmywbvficgybaxd.supabase.co/auth/v1/authorize';
const callback = encodeURIComponent('https://foundercontrolroom.org/auth/callback');
const target = provider + '?provider=google&redirect_to=' + callback + '&state=fixture-private';
const redirect = (location, status = 303) => new Response(null, { status, headers: { location } });

async function proof({ version = expected, first = redirect(target), second = redirect('https://accounts.google.com/o/oauth2/v2/auth?state=fixture-private') } = {}) {
  const calls = [];
  const receipt = await checkGoogleHandoff({ expectedRelease: expected, sourceCommit: source,
    fetchImpl: async (url, init) => {
      assert.equal(init.redirect, 'manual');
      calls.push(url);
      return url.endsWith('/version') ? Response.json({ gitSha: version }) : calls.length === 2 ? first : second;
    },
  });
  return { receipt, calls };
}
test('matched release reaches Google without following consent or storing state', async () => {
  const { receipt, calls } = await proof();
  assert.equal(isVerifiedHandoff(receipt), true);
  assert.equal(receipt.fullSignInVerified, false);
  assert.equal(receipt.authorizationGranted, false);
  assert.equal(calls.length, 3);
  assert.ok(calls.every((v) => !v.includes('accounts.google.com')));
  assert.doesNotMatch(JSON.stringify(receipt), /fixture-private/);
});
test('the observed disabled-provider error is not a pass', async () => {
  const { receipt } = await proof({second: Response.json({
    error_code: 'validation_failed', msg: 'Unsupported provider: provider is not enabled',
  }, { status: 400 }) });
  assert.equal(receipt.handoff, 'GOOGLE_PROVIDER_DISABLED');
  assert.equal(isVerifiedHandoff(receipt), false);
});
test('an older serving revision is not release proof even when auth redirects', async () => {
  const { receipt } = await proof({version: 'c'.repeat(40)});
  assert.equal(receipt.handoff, 'GOOGLE_CONSENT_REDIRECT_VERIFIED');
  assert.equal(receipt.releaseIdentity, 'mismatch');
  assert.equal(isVerifiedHandoff(receipt), false);
});
for (const [name, link] of [
  ['foreign provider', 'https://wrong.invalid/auth/v1/authorize?provider=google&redirect_to=' + callback],
  ['foreign callback', provider + '?provider=google&redirect_to=https://wrong.invalid'],
  ['multiple callbacks', target + '&redirect_to=' + callback],
  ['credentialed URL', target.replace('https://', 'https://user:pass@')],
]) {
  test('never follows a ' + name, async () => {
    const { receipt, calls } = await proof({first:redirect(link)});
    assert.equal(receipt.handoff, 'FCR_REDIRECT_NOT_VERIFIED');
    assert.equal(calls.length, 2);
  });
}
test('a non-Google provider redirect is not a pass and is not followed', async () => {
  const { receipt, calls } = await proof({second:redirect('https://wrong.invalid/o/oauth2/auth')});
  assert.equal(isVerifiedHandoff(receipt), false);
  assert.equal(calls.length, 3);
});
test('missing deployment evidence stops before sending network requests', async () => {
  await assert.rejects(() => checkGoogleHandoff({ sourceCommit: source,
    fetchImpl: () => assert.fail('no request expected'),
  }), /exact deployment SHA/);
});
