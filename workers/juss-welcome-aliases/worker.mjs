const destinations = new Map([
  ['www.welcome.foundercontrolroom.org', 'welcome.foundercontrolroom.org'],
  ['www.welcome.sekretbip.net', 'welcome.sekretbip.net'],
  ['www.parent.sekretbip.net', 'parents.sekretbip.net'],
]);

export default {
  fetch(request) {
    const incoming = new URL(request.url);
    const destination = destinations.get(incoming.hostname);
    if (!destination) return new Response('Not found', { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const location = new URL(`https://${destination}`);
    location.pathname = incoming.pathname;
    location.search = incoming.search;
    return new Response(null, {
      status: 307,
      headers: { Location: location.href, 'Cache-Control': 'no-store' },
    });
  },
};
