import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../public/member/member.js', import.meta.url), 'utf8');
const ready = { success: true, data: { member: { email: 'member@example.test' }, workspace: { projects: [], agents: [], activity: [] } } };
const now = 1_000_000;

async function visit({ hash = '', status = 200, storage = new Map(), timestamp = now, payload = ready, denied = false } = {}) {
  const values = new Map();
  const redirects = [], replacements = [], events = [];
  const node = (id) => {
    if (!values.has(id)) values.set(id, { addEventListener() {} });
    return values.get(id);
  };
  runInNewContext(source, {
    document: { getElementById: node },
    location: { hash, replace: (url) => redirects.push(url) },
    history: { replaceState: (_state, _label, url) => replacements.push(url) },
    window: { dispatchEvent: (event) => events.push(event.type) },
    Event,
    Date: { now: () => timestamp },
    sessionStorage: {
      getItem: (key) => { if (denied) throw new Error('disabled'); return storage.get(key) ?? null; },
      setItem: (key, value) => { if (denied) throw new Error('disabled'); storage.set(key, value); },
      removeItem: (key) => storage.delete(key),
    },
    fetch: async () => ({ status, ok: status === 200, json: async () => payload }),
  });
  await new Promise((resolve) => setImmediate(resolve));
  return { redirects, replacements, events, values };
}

test('support sign-in restores Messages once after the member is verified', async () => {
  const storage = new Map();
  const signedOut = await visit({ hash: '#messages', status: 401, storage });
  assert.deepEqual(signedOut.redirects, ['/welcome']);
  assert.deepEqual(signedOut.replacements, []);
  assert.equal(storage.size, 1);
  const signedIn = await visit({ storage, timestamp: now + 1 });
  assert.deepEqual(signedIn.replacements, ['/member/#messages']);
  assert.deepEqual(signedIn.events, ['fcr-member-ready']);
  assert.equal(storage.size, 0);
  assert.deepEqual((await visit({ storage })).replacements, []);
});

test('other fragments are ignored, and a stale intent never redirects', async () => {
  const storage = new Map();
  await visit({ hash: '#discover', status: 403, storage });
  assert.equal(storage.size, 0);
  await visit({ hash: '#messages', status: 401, storage });
  assert.deepEqual((await visit({ storage, timestamp: now + 30 * 60_000 + 1 })).replacements, []);
  assert.equal(storage.size, 0);
});

test('unverified sessions never restore intent, and denied storage does not block sign-in', async () => {
  const storage = new Map();
  await visit({ hash: '#messages', status: 401, storage });
  const unverified = await visit({ storage, payload: { success: false } });
  assert.deepEqual(unverified.replacements, []);
  assert.deepEqual(unverified.events, []);
  const denied = await visit({ hash: '#messages', status: 401, denied: true });
  assert.deepEqual(denied.redirects, ['/welcome']);
  assert.deepEqual((await visit({ denied: true })).events, ['fcr-member-ready']);
});

test('a different member section takes priority over pending Messages', async () => {
  const storage = new Map();
  await visit({ hash: '#messages', status: 401, storage });
  assert.deepEqual((await visit({ hash: '#learn', storage })).replacements, []);
  assert.equal(storage.size, 0);
});

test('the support panel opens only after member verification, using the restored Messages anchor', async () => {
  const support = await readFile(new URL('../public/assets/fcr-support.js', import.meta.url), 'utf8');
  const listeners = new Map();
  const location = { hash: '' };
  const accessed = [];
  let scrolls = 0;
  const noOp = { addEventListener() {}, replaceChildren() {}, querySelectorAll: () => [] };
  const form = { ...noOp, elements: { namedItem: () => ({ value: '' }) }, querySelector: () => ({}) };
  const panel = {
    dataset: { fcrSupport: 'member' },
    querySelector: (selector) => selector === '[data-support-form]' ? form : noOp,
    scrollIntoView: () => { scrolls++; },
  };
  runInNewContext(support, {
    location,
    document: { querySelector: () => panel, getElementById: () => ({ hidden: true }) },
    window: { addEventListener: (name, listener) => listeners.set(name, listener) },
    fetch: async (url) => {
      accessed.push(url);
      return { ok: true, json: async () => ({ success: true, data: { messages: [] } }) };
    },
  });
  assert.deepEqual(accessed, []);
  assert.equal(scrolls, 0);
  location.hash = '#messages';
  listeners.get('fcr-member-ready')();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(accessed, ['/auth/member/support']);
  assert.equal(scrolls, 1);
});
