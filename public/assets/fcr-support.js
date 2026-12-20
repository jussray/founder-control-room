(() => {
  'use strict';
  const panel = document.querySelector('[data-fcr-support]');
  if (!panel) return;
  const find = (name) => panel.querySelector('[data-support-' + name + ']');
  const founder = panel.dataset.fcrSupport === 'founder';
  const endpoint = founder ? '/api/founder/support' : '/auth/member/support';
  const status = find('status'), thread = find('thread'), form = find('form');
  const refresh = find('refresh'), input = form.elements.namedItem('body');
  const submit = form.querySelector('button[type="submit"]'), list = find('list'), signin = find('signin');
  const validId = (id) => typeof id === 'string' && /^[a-z0-9-]{1,64}$/i.test(id);
  let active = null, ready = founder, busy = false, unconfirmed = null;

  async function request(path, method = 'GET', body) {
    const headers = { Accept: 'application/json' };
    const options = { method, headers, cache: 'no-store', credentials: 'same-origin', redirect: 'error' };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify({ body });
    }
    const response = await fetch(path, options);
    if (!response.ok) throw Object.assign(new Error('Support request unavailable'), { status: response.status });
    const payload = await response.json();
    if (payload?.success !== true || !payload.data) throw new Error('Unexpected support response');
    return payload.data;
  }

  function renderMessages(messages) {
    if (!Array.isArray(messages) || messages.some((m) => !validId(m?.id) ||
      !['member','support'].includes(m.author) || typeof m.body !== 'string' ||
      !Number.isFinite(Date.parse(m.createdAt)))) throw new Error('Unexpected support thread');
    const entries = messages.map((m) => {
      const wrap = document.createElement('article');
      wrap.className = 'fcr-support-entry';
      wrap.dataset.author = m.author;
      const author = document.createElement('strong');
      author.textContent = m.author === 'support' ? 'FCR Support' : founder ? 'Member' : 'You';
      const body = document.createElement('p');
      body.textContent = m.body;
      const time = document.createElement('time');
      time.dateTime = m.createdAt;
      time.textContent = new Date(m.createdAt).toLocaleString();
      wrap.append(author, body, time);
      return wrap;
    });
    thread.replaceChildren(...entries);
    if (unconfirmed?.path === activePath()) {
      const { body, since } = unconfirmed;
      if (input.value.trim() === body && messages.some((m) =>
        m.author === (founder ? 'support' : 'member') && m.body === body && Date.parse(m.createdAt) >= since)) input.value = '';
      unconfirmed = null;
    }
    status.textContent = messages.length ? 'Conversation up to date.' : 'No messages yet.';
    form.hidden = false;
  }

  function lock(locked) {
    busy = locked;
    refresh.disabled = locked;
    submit.disabled = locked || unconfirmed !== null;
    input.readOnly = locked;
    list?.querySelectorAll('button').forEach((button) => { button.disabled = locked; });
  }

  function fail(error, sending = false) {
    if ([401, 403].includes(error?.status)) {
      thread.replaceChildren();
      list?.replaceChildren();
      form.reset();
      unconfirmed = null;
      form.hidden = true;
      if (signin) signin.hidden = false;
      status.textContent = 'Sign in with the right account to open this inbox.';
      return;
    }
    if (sending) {
      status.textContent = error?.status === 429 ? 'Please wait before sending again.'
        : 'Couldn’t confirm delivery. Refresh the conversation before sending again.';
    } else {
      form.hidden = true;
      status.textContent = 'Messages couldn’t load. Try refreshing.';
    }
  }

  const activePath = () => founder ? endpoint + '/' + active : endpoint;
  async function loadConversation() {
    renderMessages((await request(activePath())).messages);
  }

  async function changeThread(id) {
    if (busy || !validId(id) || (active && active !== id && input.value.trim())) {
      if (!busy && input.value.trim()) status.textContent = 'Send or clear this draft before switching conversations.';
      return;
    }
    active = id;
    list.querySelectorAll('button').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.threadId === id));
    });
    lock(true);
    form.hidden = true;
    thread.replaceChildren();
    status.textContent = 'Loading conversation…';
    try { await loadConversation(); }
    catch (error) { fail(error); }
    finally { lock(false); }
  }

  async function load() {
    if (!ready || busy) return;
    lock(true);
    status.textContent = 'Loading messages…';
    if (signin) signin.hidden = true;
    try {
      if (founder) {
        const { threads } = await request(endpoint);
        if (!Array.isArray(threads) || threads.some((item) => !validId(item?.id) ||
          !Number.isFinite(Date.parse(item.lastMessageAt)))) throw new Error('Unexpected support inbox');
        const buttons = threads.map((item, i) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.disabled = true;
          button.dataset.threadId = item.id;
          button.textContent = 'Conversation ' + (i+1) + ' · ' + new Date(item.lastMessageAt).toLocaleString();
          button.setAttribute('aria-pressed', String(active === item.id));
          button.addEventListener('click', () => void changeThread(item.id));
          return button;
        });
        list.replaceChildren(...buttons);
        if (active && threads.some((item) => item.id === active)) await loadConversation();
        else {
          active = null;
          thread.replaceChildren();
          form.hidden = true;
          status.textContent = threads.length ? 'Choose a conversation.' : 'No support conversations yet.';
        }
      } else await loadConversation();
    } catch (error) { fail(error); }
    finally { lock(false); }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = input.value.trim();
    if (busy || unconfirmed || !ready || (founder && !active) || !body || body.length > 2000) return;
    const since = Date.now() - 5_000;
    lock(true);
    status.textContent = 'Sending…';
    try {
      const { message } = await request(activePath(), 'POST', body);
      if (!validId(message?.id)) throw new Error('Missing delivery receipt');
      input.value = '';
      try {
        await loadConversation();
        status.textContent = 'Sent in FCR.';
      } catch (error) {
        fail(error);
        if (![401, 403].includes(error?.status)) status.textContent = 'Sent in FCR. Refresh to see the updated conversation.';
      }
    } catch (error) {
      if (!error?.status || error.status >= 500) unconfirmed = { path: activePath(), body, since };
      fail(error, true);
    }
    finally { lock(false); }
  });
  refresh.addEventListener('click', () => void load());
  if (founder) void load();
  else {
    window.addEventListener('fcr-member-ready', () => { ready = true; void load(); });
    if (document.getElementById('workspace')?.hidden === false) { ready = true; void load(); }
    if (location.hash === '#messages') window.addEventListener('fcr-member-ready', () => panel.scrollIntoView(), { once: true });
  }
})();
