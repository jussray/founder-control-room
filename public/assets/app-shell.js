// One public app shell: Discover / Learn / Messages / Community are
// always in-app. A signed-in public account adds its profile. Any
// additional private surface is supplied ONLY by the authenticated
// server response below — its label and route never ship in this
// public script, so signed-out and public-account visitors receive
// no private UI, copy, or route from the shell.
(function () {
  var mount = document.querySelector('[data-app-shell]');
  if (!mount) return;
  var here = location.pathname;
  function link(href, label, key) {
    var active = href.split('#')[0] === here && href.indexOf('#') === -1;
    return '<a class="fcr-shell-link' + (active ? ' on' : '') + '" href="' + href +
      '" data-shell="' + key + '"' + (active ? ' aria-current="page"' : '') + '>' + label + '</a>';
  }
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function render(role) {
    var items = [
      link('/#discover', 'Discover', 'discover'),
      link('/member/#learn', 'Learn', 'learn'),
      link('/member/#messages', 'Messages', 'messages'),
      link('/member/#community', 'Community', 'community'),
    ];
    if (role.member) items.push(link('/member/', 'Your profile', 'profile'));
    var nav = role.privateNav;
    if (nav && typeof nav.href === 'string' && typeof nav.label === 'string' &&
        nav.href.charAt(0) === '/' && nav.href.charAt(1) !== '/') {
      items.push(link(escapeHtml(nav.href), escapeHtml(nav.label), 'private'));
    } else { nav = null; }
    if (!role.member && !nav) items.push(link('/welcome', 'Sign in', 'signin'));
    if (mount.hasAttribute('data-shell-inline')) {
      mount.innerHTML = (role.member ? link('/member/', 'Your profile', 'profile') : '') +
        (nav ? link(escapeHtml(nav.href), escapeHtml(nav.label), 'private') : '');
    } else {
      mount.innerHTML =
      '<nav class="fcr-shell" aria-label="Founder Control Room app" data-app-shell-nav>' +
      '<a class="fcr-shell-brand" href="/">FCR</a>' + items.join('') + '</nav>';
    }
    mount.setAttribute('data-shell-role',
      nav && role.member ? 'private+member' : nav ? 'private' : role.member ? 'member' : 'public');
  }
  render({ member: false, privateNav: null });
  function probe(path) {
    return fetch(path, { credentials: 'same-origin', headers: { accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json().catch(function () { return {}; }) : null; })
      .catch(function () { return null; });
  }
  Promise.all([probe('/auth/member/me'), probe('/auth/me')]).then(function (results) {
    var payload = results[1] && results[1].data ? results[1].data : results[1];
    render({ member: Boolean(results[0]), privateNav: payload && payload.shellNav ? payload.shellNav : null });
  });
})();
