import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_ORIGIN, isPublicVisualRequest, classifyPublicVisual } from './fcr-live-visual-witness.mjs';

test('the witness accepts only the canonical public homepage and static GET/HEAD assets', () => {
  for (const path of ['/', '/cinematic-direction.css', '/assets/front-door/card-stories.jpg']) {
    assert.equal(isPublicVisualRequest(PUBLIC_ORIGIN + path, 'GET'), true);
    assert.equal(isPublicVisualRequest(PUBLIC_ORIGIN + path, 'HEAD'), true);
  }
  for (const path of ['/control-room/', '/api/auth', '/assets/private.json', '/?token=not-a-real-token']) {
    assert.equal(isPublicVisualRequest(PUBLIC_ORIGIN + path, 'GET'), false);
  }
  for (const url of ['https://example.com/', 'http://www.foundercontrolroom.org/', 'https://www.foundercontrolroom.org/', 'https://invalid.test@foundercontrolroom.org/']) {
    assert.equal(isPublicVisualRequest(url, 'GET'), false);
  }
  assert.equal(isPublicVisualRequest(PUBLIC_ORIGIN + '/', 'POST'), false);
});

test('challenge or redirect is blocked and visible regressions cannot count as observed', () => {
  const good = { documentBlocked: false, httpStatus: 200, heroVisible: true, artworkCount: 4, artworkReadyCount: 4,
    pageErrorCount: 0, overflow: false, privateUiVisible: false, liveUrlMatched: true };
  assert.equal(classifyPublicVisual(good), 'OBSERVED');
  for (const patch of [{ httpStatus: 403 }, { httpStatus: 302 }, { documentBlocked: true }]) {
    assert.equal(classifyPublicVisual({ ...good, ...patch }), 'BLOCKED');
  }
  for (const patch of [{ artworkReadyCount: 3 }, { heroVisible: false }, { pageErrorCount: 1 }, { overflow: true },
    { privateUiVisible: true }, { liveUrlMatched: false }]) {
    assert.equal(classifyPublicVisual({ ...good, ...patch }), 'REVIEW_REQUIRED');
  }
});
