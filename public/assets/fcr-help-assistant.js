// Public FCR FAQ answers only. No network, storage, analytics, account lookup, or model.
const MESSAGES = '/member/#messages';
const FAQ = '/faq.html';

export const TOPICS = Object.freeze({
  access: Object.freeze({
    label: 'Access and sign-in',
    answer: 'You can explore the public site without an account. Sign in to open your personal workspace and Messages. Founder tools require separate authorization.',
    href: '/welcome', link: 'Go to sign-in',
  }),
  audit: Object.freeze({
    label: 'What an audit covers',
    answer: 'A Founder Proof Audit is an evidence-backed assessment of one agreed system. The current offer defines its scope. It is not a penetration test or a certification.',
    href: FAQ, link: 'Read the audit FAQ',
  }),
  changes: Object.freeze({
    label: 'Repairs after an audit',
    answer: 'Production changes or repairs are not included in an audit and require separate, explicit authorization.',
    href: FAQ, link: 'Read the audit FAQ',
  }),
  offers: Object.freeze({
    label: 'Available offers',
    answer: 'Only offers confirmed as available in the current listing can be ordered. Draft products and early-development software are not automatically available for purchase.',
    href: '/services.html', link: 'Browse services',
  }),
  delivery: Object.freeze({
    label: 'Delivery and downloads',
    answer: 'Delivery depends on the offer. If its listing does not specify timing, the deliverable, or how you get access, confirm those details before purchasing.',
    href: '/delivery.html', link: 'See delivery information',
  }),
  order: Object.freeze({
    label: 'Help with an order',
    answer: 'Sign in and open Messages to reach FCR Support. You can include the order number there. Keep passwords, recovery codes, and card details out of messages.',
    href: MESSAGES, link: 'Open private Messages',
  }),
});

const UNKNOWN = Object.freeze({
  label: 'Not in the FAQ',
  answer: 'I don’t have a verified FAQ answer for that. You can check the full FAQ or open private Messages to ask FCR Support. Nothing you typed here is carried over.',
  href: FAQ, link: 'Read the full FAQ',
});

export function faqTopic(question) {
  const display = String(question ?? '').normalize('NFKC').toLowerCase().replace(/[’']/g, '');
  // Each branch is scoped; outside those topics we hand off instead of guessing.
  if (/\b(technical (issue|problem)|crash|defect|breach|vulnerability|lost data|outage|refund|cancel|dispute|fraud|billing|payment failed|charge|charged|stock|inventory|quote|current price|how much)\b/.test(display)) return null;
  if (/\b(order (number|status|problem|help)|order(s)? (arrive|missing)|missing order|help with (an? |my )?order|my order|track(ing)? (an? |my )?order|contact (fcr )?support|talk to (a )?(person|human))\b/.test(display)) return 'order';
  if (/\b(repair(s)?|production (change|fix)|fix (my|our|the) (app|site|system))\b/.test(display) && /\baudit\b/.test(display)) return 'changes';
  if (/\b(audit|assessment)\b/.test(display)) return 'audit';
  if (/\b(sign[ -]?in|log[ -]?in|account|guest|public access|sign[ -]?up)\b/.test(display)) return 'access';
  if (/\b(deliver(y|ed|able)?|download(s)?|when (will|do)|arrival|how long)\b/.test(display)) return 'delivery';
  if (/\b(offer(s)?|product(s)?|available (to|for)|what (can|may) i (buy|order)|browse services)\b/.test(display)) return 'offers';
  if (/^\s*(order help|support|access|orders|delivery|audit|offers)\s*[?.!]?\s*$/.test(display)) {
    if (/order|support/.test(display)) return 'order';
    if (/access/.test(display)) return 'access';
  }
  return null;
}

function mountFaq(root) {
  const composer = root.querySelector('form');
  const field = composer.querySelector('input');
  const choices = root.querySelector('[data-faq-choices]');
  const turn = root.querySelector('[data-faq-turn]');
  function show(key) {
    const topic = key ? TOPICS[key] : UNKNOWN;
    for (const chip of choices.querySelectorAll('button')) {
      chip.setAttribute('aria-pressed', String(chip.dataset.topic === key));
    }
    const label = document.createElement('p');
    label.className = 'fcr-help-topic';
    label.textContent = topic.label;
    const answer = document.createElement('p');
    answer.textContent = topic.answer;
    const read = document.createElement('a');
    read.href = topic.href;
    read.textContent = topic.link;
    turn.replaceChildren(label, answer, read);
  }
  for (const [key, topic] of Object.entries(TOPICS)) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.dataset.topic = key;
    chip.textContent = topic.label;
    chip.setAttribute('aria-pressed', 'false');
    chip.addEventListener('click', () => show(key));
    choices.append(chip);
  }
  composer.addEventListener('submit', (event) => {
    event.preventDefault();
    const question = field.value.trim();
    field.value = '';
    if (question) show(faqTopic(question));
  });
  turn.textContent = 'How can I help? Pick a topic or ask a short FAQ question about FCR.';
  choices.hidden = false;
  composer.hidden = false;
}

if (typeof document !== 'undefined') {
  const root = document.getElementById('fcr-help-assistant');
  if (root) mountFaq(root);
}
