(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  // A one-time navigation hint for the explicit Messages link. Never auth state.
  const messagesIntentKey = 'fcr-support-messages-until';
  const messagesIntentLifetimeMs = 30 * 60_000;
  function rememberMessagesIntent() {
    if (location.hash !== '#messages') return;
    try { sessionStorage.setItem(messagesIntentKey, String(Date.now() + messagesIntentLifetimeMs)); }
    catch { /* Sign-in still works if storage is unavailable. */ }
  }
  function restoreMessagesIntent() {
    try {
      const expires = Number(sessionStorage.getItem(messagesIntentKey));
      sessionStorage.removeItem(messagesIntentKey);
      const now = Date.now();
      if (!location.hash && expires > now && expires <= now + messagesIntentLifetimeMs) {
        history.replaceState(history.state, '', '/member/#messages');
      }
    } catch { /* The regular workspace remains available. */ }
  }

  async function load() {
    $('loading').hidden = false; $('workspace').hidden = true; $('unavailable').hidden = true;
    try {
      const response = await fetch('/auth/member/me', {
        credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
      });
      if (response.status === 401 || response.status === 403) {
        rememberMessagesIntent();
        location.replace('/welcome'); return;
      }
      if (!response.ok) throw new Error('Member service unavailable');
      const payload = await response.json();
      const member = payload && payload.success === true && payload.data && payload.data.member;
      const workspace = payload && payload.data && payload.data.workspace;
      if (!member || typeof member.email !== 'string' ||
          !workspace || !Array.isArray(workspace.projects) || workspace.projects.length ||
          !Array.isArray(workspace.agents) || workspace.agents.length ||
          !Array.isArray(workspace.activity) || workspace.activity.length) {
        throw new Error('Unexpected member response');
      }
      $('member-email').textContent = member.email;
      // Bind assistant-only UI to the identity returned with this workspace.
      // This marker is non-authorizing, in-memory DOM state; never persisted.
      const assistantSubject=payload.data.assistantSubject;
      if(typeof assistantSubject==='string'&&/^[a-f0-9]{64}$/.test(assistantSubject)){
        $('workspace').dataset.assistantSubject=assistantSubject;
      }
      $('loading').hidden = true; $('workspace').hidden = false;
      restoreMessagesIntent();
      window.dispatchEvent(new Event('fcr-member-ready'));
    } catch {
      $('loading').hidden = true; $('unavailable').hidden = false;
    }
  }
  $('sign-out').addEventListener('click', async () => {
    const button = $('sign-out'); button.disabled = true;
    $('notice').hidden = true;
    try {
      const response = await fetch('/auth/member/logout', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      if (!response.ok) throw new Error('Logout could not be verified');
      location.replace('/welcome');
    } catch {
      button.disabled = false;
      $('notice').textContent = 'Logout did not complete. Your session is still active; please try again.';
      $('notice').hidden = false;
    }
  });
  $('retry').addEventListener('click', load);
  void load();
})();
