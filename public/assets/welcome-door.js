/* Founder Control Room welcome door. External file: CSP is script-src 'self' (public/_headers).
   Contract: WELCOME_DOOR_CONTRACT.md v1.1. Session envelope: {success:true, data:{founder:{email}}}. */
(function () {
  'use strict';
  var body = document.body;
  var cfg = {
    sessionUrl: body.dataset.sessionUrl || '/auth/me',
    magicUrl: body.dataset.magicUrl || '/auth/magic-link',
    memberUrl: body.dataset.memberUrl || '/auth/member/me',
    memberMagicUrl: body.dataset.memberMagicUrl || '/auth/member/magic-link',
    enterUrl: body.dataset.enterUrl || '/control-room/',
    enabled: body.dataset.enabled !== 'false',
    timeoutMs: 4000
  };
  var door = document.getElementById('door');
  var $ = function (id) { return document.getElementById(id); };
  var STATUS = {
    checking: 'Checking session…',
    signed_out: 'Session check complete. Email delivery not verified.',
    degraded: 'Sign-in could not be verified',
    sent: 'Request accepted. If eligible, a sign-in link may arrive.'
  };

  function setState(state) {
    door.dataset.state = state;
    var sections = door.querySelectorAll('[data-for]');
    for (var i = 0; i < sections.length; i++) {
      sections[i].hidden = sections[i].dataset.for !== state;
    }
    $('statusline').textContent = STATUS[state] || '';
  }

  function withTimeout(promise, ms) {
    return Promise.race([promise, new Promise(function (_, reject) {
      setTimeout(function () { reject(new Error('timeout')); }, ms);
    })]);
  }

  function isJsonResponse(response) {
    return /^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '');
  }

  async function acceptedSignIn(response) {
    if (response.status !== 202 || !isJsonResponse(response)) return false;
    try { var result = await response.json(); return result && result.success === true && typeof result.data?.message === 'string'; }
    catch { return false; }
  }

  /* JSON 401/403 is a session response, not proof of email delivery. */
  var readiness = { founder: false, member: false, workspace: false };
  function applyReadiness(s) {
    readiness = s.readiness || { founder: false, member: false, workspace: false };
    $('member-tier').hidden = !readiness.member;
    $('workspace-tier').hidden = !readiness.workspace;
    $('partial-readiness').hidden = s.state !== 'signed_out' || (readiness.member && readiness.workspace);
  }
  function resolveState() {
    if (!cfg.enabled) return Promise.resolve({ state: 'degraded' });
    return withTimeout(fetch(cfg.sessionUrl, {
      credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' }
    }), cfg.timeoutMs).then(function (r) {
      if ((r.status === 401 || r.status === 403) && isJsonResponse(r)) {
        return withTimeout(fetch(cfg.memberUrl, {
          credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' }
        }), cfg.timeoutMs).then(function (memberResponse) {
          if ((memberResponse.status === 401 || memberResponse.status === 403) && isJsonResponse(memberResponse)) {
            return withTimeout(fetch('/workspace/me', {
              credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' }
            }), cfg.timeoutMs).then(function (workspaceResponse) {
              if ((workspaceResponse.status === 401 || workspaceResponse.status === 403) && isJsonResponse(workspaceResponse)) return { state: 'signed_out', readiness: { founder: true, member: true, workspace: true } };
              if (!workspaceResponse.ok || !isJsonResponse(workspaceResponse)) return { state: 'signed_out', readiness: { founder: true, member: true, workspace: false } };
              return workspaceResponse.json().then(function (payload) {
                var owner = payload && (payload.founder || (payload.data && payload.data.founder));
                return owner && owner.role === 'workspace_owner' && owner.workspaceId
                  ? { state: 'signed_workspace' } : { state: 'signed_out', readiness: { founder: true, member: true, workspace: false } };
              });
            }).catch(function () { return { state: 'signed_out', readiness: { founder: true, member: true, workspace: false } }; });
          }
          if (!memberResponse.ok || !isJsonResponse(memberResponse)) return { state: 'signed_out', readiness: { founder: true, member: false, workspace: false } };
          return memberResponse.json().then(function (payload) {
            return payload && payload.success && payload.data && payload.data.member
              ? { state: 'signed_member' } : { state: 'signed_out', readiness: { founder: true, member: false, workspace: false } };
          });
        }).catch(function () { return { state: 'signed_out', readiness: { founder: true, member: false, workspace: false } }; });
      }
      if (!r.ok || !isJsonResponse(r)) return { state: 'degraded' };
      return r.json().then(function (j) {
        var founder = j && j.data && j.data.founder;
        return founder ? { state: 'signed_in', email: founder.email } : { state: 'degraded' };
      });
    }).catch(function () { return { state: 'degraded' }; });
  }

  function boot() {
    resolveState().then(function (s) {
      if (s.state === 'signed_in') { location.replace(cfg.enterUrl); return; }
      if (s.state === 'signed_workspace') { location.replace('/app/'); return; }
      if (s.state === 'signed_member') { location.replace('/member/'); return; }
      applyReadiness(s);
      setState(s.state);
    });
  }

  $('magic').addEventListener('submit', function (e) {
    e.preventDefault();
    if (door.dataset.state !== 'signed_out' || !readiness.founder) return;
    var email = $('email').value.trim();
    var err = $('formerr');
    err.hidden = true;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err.textContent = 'Enter a valid email.'; err.hidden = false; $('email').focus(); return; }
    var btn = $('primary'); btn.disabled = true; btn.textContent = 'Sending…';
    withTimeout(fetch(cfg.magicUrl, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ email: email })
    }), cfg.timeoutMs).then(async function (r) {
      if (await acceptedSignIn(r)) { btn.textContent = 'Check your email'; $('statusline').textContent = STATUS.sent; return; }
      btn.disabled = false; btn.textContent = 'Send sign-in link';
      if (r.status === 400) { err.textContent = 'Enter a valid email.'; err.hidden = false; return; }
      if (r.status === 429) { err.textContent = 'Too many requests. Wait a few minutes and try again.'; err.hidden = false; return; }
      setState('degraded');
    }).catch(function () {
      btn.disabled = false; btn.textContent = 'Send sign-in link';
      setState('degraded');
    });
  });

  $('member-magic').addEventListener('submit', function (e) {
    e.preventDefault();
    if (door.dataset.state !== 'signed_out' || !readiness.member) return;
    var email = $('member-email').value.trim();
    var err = $('member-formerr');
    err.hidden = true;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      err.textContent = 'Enter a valid email.'; err.hidden = false; $('member-email').focus(); return;
    }
    var btn = $('member-primary'); btn.disabled = true; btn.textContent = 'Sending…';
    withTimeout(fetch(cfg.memberMagicUrl, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ email: email })
    }), cfg.timeoutMs).then(async function (r) {
      if (await acceptedSignIn(r)) {
        btn.textContent = 'Check your inbox'; $('statusline').textContent = STATUS.sent; return;
      }
      btn.disabled = false; btn.textContent = 'Continue to my workspace';
      if (r.status === 400 || r.status === 429) {
        err.textContent = r.status === 429 ? 'Too many requests. Try later.' : 'Enter a valid email.';
        err.hidden = false; return;
      }
      setState('degraded');
    }).catch(function () { btn.disabled = false; setState('degraded'); });
  });
  $('workspace-magic').addEventListener('submit', function (e) {
    e.preventDefault();
    if (door.dataset.state !== 'signed_out' || !readiness.workspace) return;
    var email = $('workspace-email').value.trim();
    var err = $('workspace-formerr');
    var btn = $('workspace-primary');
    err.hidden = true;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      err.textContent = 'Enter a valid email.'; err.hidden = false; return;
    }
    btn.disabled = true; btn.textContent = 'Sending…';
    withTimeout(fetch('/auth/workspace/magic-link', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ email: email })
    }), cfg.timeoutMs).then(async function (r) {
      if (await acceptedSignIn(r)) { btn.textContent = 'Check your inbox'; $('statusline').textContent = STATUS.sent; return; }
      btn.disabled = false; btn.textContent = 'Email me a secure link';
      if (r.status === 400 || r.status === 429) {
        err.textContent = r.status === 429 ? 'Too many requests. Try later.' : 'Enter a valid email.';
        err.hidden = false; return;
      }
      setState('degraded');
    }).catch(function () { btn.disabled = false; btn.textContent = 'Email me a secure link'; setState('degraded'); });
  });
  function retryReadiness() { applyReadiness({}); setState('checking'); boot(); }
  $('retry').addEventListener('click', retryReadiness);
  $('partial-retry').addEventListener('click', retryReadiness);
  boot();
})();
