// One app shell for everyone, Facebook-style: the same app for public
// accounts and the founder. Discover / Learn / Messages / Community are
// always in-app; role surfaces appear alongside them — a public account
// gets its Profile, the founder account ALSO gets Founder surfaces in the
// same shell. Nothing is one-or-other, and no surface replaces another.
(function () {
  var mount = document.querySelector('[data-app-shell]');
  if (!mount) return;

  var here = location.pathname;
  function link(href, label, key) {
    var active = href.split('#')[0] === here && href.indexOf('#') === -1;
    return '<a class="fcr-shell-link' + (active ? ' on' : '') + '" href="' + href +
      '" data-shell="' + key + '"' + (active ? ' aria-current="page"' : '') + '>' + label + '</a>';
  }

  function render(role) {
    // role: { member: bool, founder: bool } — both can be true at once.
    var items = [
      link('/#discover', 'Discover', 'discover'),
      link('/member/#learn', 'Learn', 'learn'),
      link('/member/#messages', 'Messages', 'messages'),
      link('/member/#community', 'Community', 'community'),
    ];
    if (role.member) items.push(link('/member/', 'Your profile', 'profile'));
    if (role.founder) items.push(link('/control-room/', 'Founder', 'founder'));
    if (!role.member && !role.founder) items.push(link('/welcome', 'Sign in', 'signin'));
    mount.innerHTML =
      '<nav class="fcr-shell" aria-label="Founder Control Room app" data-app-shell-nav>' +
      '<a class="fcr-shell-brand" href="/">FCR</a>' + items.join('') + '</nav>';
    mount.setAttribute('data-shell-role',
      role.founder && role.member ? 'founder+member' : role.founder ? 'founder' : role.member ? 'member' : 'public');
  }

  render({ member: false, founder: false });

  function probe(path) {
    return fetch(path, { credentials: 'same-origin', headers: { accept: 'application/json' } })
      .then(function (r) { return r.ok; })
      .catch(function () { return false; });
  }
  Promise.all([probe('/auth/member/me'), probe('/auth/me')]).then(function (results) {
    render({ member: results[0], founder: results[1] });
  });
})();
