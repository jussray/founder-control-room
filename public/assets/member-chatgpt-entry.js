/* First-party member entry only. Unavailable providers never appear. */
(function () {
  'use strict';
  if (location.origin !== 'https://foundercontrolroom.org') return;
  var forms = ['member-magic', 'auth-signup-form', 'auth-signin-form']
    .map(function (id) { return document.getElementById(id); }).filter(Boolean);
  if (!forms.length) return;
  var pending = false;
  var buttons = [];
  var base = '/auth/member/chatgpt/';
  function setDisabled(value) { buttons.forEach(function (button) { button.disabled = value; }); }
  async function start(status) {
    if (pending) return;
    pending = true;
    setDisabled(true);
    status.textContent = 'Connecting securely…';
    try {
      var response = await fetch(base + 'start', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ consent: true })
      });
      if (!response.ok) throw Error('unavailable');
      var body = await response.json();
      var destination = new URL(body.data.url);
      if (destination.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(destination.hostname)
          || destination.port || destination.username || destination.password
          || destination.pathname !== '/auth/v1/authorize'
          || destination.searchParams.get('provider') !== 'custom:chatgpt'
          || destination.searchParams.get('redirect_to') !== location.origin + base + 'callback') throw Error('invalid destination');
      location.assign(destination.href);
    } catch {
      pending = false;
      setDisabled(false);
      status.textContent = 'ChatGPT sign-in is unavailable. You can still use email.';
    }
  }
  fetch(base + 'status', { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } })
    .then(function (response) { if (!response.ok) throw Error('unavailable'); return response.json(); })
    .then(function (body) {
      if (body.success !== true || !body.data || body.data.available !== true) return;
      forms.forEach(function (form) {
        var wrap = document.createElement('div');
        var button = document.createElement('button');
        var status = document.createElement('p');
        button.type = 'button';
        button.className = 'btn ghost';
        button.textContent = 'Continue with ChatGPT';
        button.setAttribute('data-oai-siwc-button', '');
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        wrap.append(button, status);
        form.after(wrap);
        buttons.push(button);
        button.addEventListener('click', function () { void start(status); });
      });
    }).catch(function () { /* Email entry is independent of the optional provider. */ });
})();
