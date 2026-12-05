/* Authentication is required; provider availability is independently gated. */
(function () {
  'use strict';
  if (location.origin !== 'https://foundercontrolroom.org') return;
  var forms = ['member-magic', 'auth-signup-form', 'auth-signin-form']
    .map(function (id) { return document.getElementById(id); }).filter(Boolean);
  if (!forms.length) return;
  var providers = [
    { key: 'chatgpt', upstream: 'custom:chatgpt', label: 'Continue with ChatGPT' },
    { key: 'google', upstream: 'google', label: 'Continue with Google' },
    { key: 'apple', upstream: 'apple', label: 'Continue with Apple' }
  ];
  var pending = false;
  var buttons = [];
  function base(provider) { return '/auth/member/' + provider.key + '/'; }
  function setDisabled(value) { buttons.forEach(function (button) { button.disabled = value; }); }
  async function start(provider, status) {
    if (pending) return;
    pending = true;
    setDisabled(true);
    status.textContent = 'Connecting securely…';
    try {
      var response = await fetch(base(provider) + 'start', {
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
          || destination.searchParams.get('provider') !== provider.upstream
          || destination.searchParams.get('redirect_to') !== location.origin + base(provider) + 'callback') throw Error('invalid destination');
      location.assign(destination.href);
    } catch {
      pending = false;
      setDisabled(false);
      status.textContent = provider.label + ' is unavailable. You can still use email.';
    }
  }
  Promise.all(providers.map(async function (provider) {
    try {
      var response = await fetch(base(provider) + 'status', { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } });
      if (!response.ok) return null;
      var body = await response.json();
      return body.success === true && body.data && body.data.available === true ? provider : null;
    } catch { return null; }
  })).then(function (available) {
    available = available.filter(Boolean);
    if (!available.length) return;
    forms.forEach(function (form) {
      var wrap = document.createElement('div');
      var note = document.createElement('p');
      var status = document.createElement('p');
      note.textContent = 'Sign-in is required. Existing verified founder accounts open the private control room; other accounts open their own member workspace.';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      wrap.append(note);
      available.forEach(function (provider) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn ghost';
        button.textContent = provider.label;
        if (provider.key === 'chatgpt') button.setAttribute('data-oai-siwc-button', '');
        button.disabled = pending;
        wrap.append(button);
        buttons.push(button);
        button.addEventListener('click', function () { void start(provider, status); });
      });
      wrap.append(status);
      form.after(wrap);
    });
  });
})();
