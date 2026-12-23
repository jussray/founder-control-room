import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { faqTopic, TOPICS } from '../public/assets/fcr-help-assistant.js';

test('FCR public assistant returns only the supported FAQ topics', () => {
  for (const [q,key] of Object.entries({
    'Can I sign in without a member account?': 'access',
    'What does a Founder Proof Audit include?': 'audit',
    'Does an audit include production repairs?': 'changes',
    'What products can I order?': 'offers',
    'How soon is delivery?': 'delivery',
    'Where is my order?': 'order',
  })) assert.equal(faqTopic(q),key,q);
  for (const q of ['Tell me a secret','Can you refund my order?','My account was charged twice','My order id is 54323 and I want a refund','What is the current stock of product X?']) assert.equal(faqTopic(q),null,q);
});

test('assistant stays first-party, does not persist, and never hands a question off', async () => {
  const file = p => readFile(new URL('../'+p,import.meta.url),'utf8');
  const [source,support,faq] = await Promise.all(['public/assets/fcr-help-assistant.js','public/support.html','public/faq.html'].map(file));
  assert.doesNotMatch(source,/\b(?:fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|localStorage|sessionStorage|indexedDB|innerHTML|console)\b/);
  assert.doesNotMatch(source,/document\.cookie/);
  assert.match(source,/field\.value = ''/);
  assert.equal(Object.values(TOPICS).filter(item => item.href.includes('/member')).length,1);
  assert.equal(TOPICS.order.href,'/member/#messages');
  assert.match(support,/Automatic FAQ assistant/i);
  assert.match(support,/href="\/member\/#messages">Message FCR privately/);
  assert.match(faq,/href="\/member\/#messages">open Messages/);
  assert.doesNotMatch(faq,/mailto:/);
});
