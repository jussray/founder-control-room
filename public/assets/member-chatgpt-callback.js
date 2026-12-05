/* The broker exchanges the authorization code server-side; no provider tokens enter the browser. */
(async function () {
  'use strict';
  var status = document.getElementById('chatgpt-status');
  if (!status) return;
  var route = /^\/auth\/member\/(chatgpt|google|apple)\/callback$/.exec(location.pathname);
  if (!route) { status.textContent = 'Invalid sign-in route.'; return; }
  var query = new URLSearchParams(location.search);
  var codes = query.getAll('code');
  var hasError = query.has('error');
  history.replaceState(null, '', location.pathname);
  if (hasError || codes.length !== 1 || !codes[0]) {
    status.textContent = 'Sign-in was not completed. Return to welcome to try again.';
    return;
  }
  try {
    var response = await fetch('/auth/member/' + route[1] + '/finish', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ code: codes[0] })
    });
    if (response.status !== 201) throw Error('unverified');
    var payload = await response.json();
    if (payload.success !== true || !payload.data) throw Error('unverified');
    // Only fixed same-origin destinations; no redirects supplied by a caller or provider.
    if (payload.data.founder && !payload.data.member) location.replace('/control-room/');
    else if (payload.data.member && !payload.data.founder) location.replace('/member/');
    else throw Error('unverified');
  } catch {
    status.textContent = 'Sign-in could not be verified. Return to welcome to try again.';
  }
})();
