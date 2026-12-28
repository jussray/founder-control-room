const hosts = new Set(['www.olympus.foundercontrolroom.org','olympus.foundercontrolroom.org']);
const files = new Set(['/','/styles.css','/assets/zeus.jpg','/assets/poseidon.jpg','/assets/hades.jpg','/assets/persephone.jpg','/assets/hermes.jpg','/assets/athena.jpg']);
const security = {
  'Content-Security-Policy': "default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'X-Frame-Options':'DENY',
  'Cache-Control':'no-store'
};
function error(status, message, more={}) {return new Response(message,{status,headers:{...security,'Content-Type':'text/plain; charset=utf-8',...more}})}
export default {async fetch(request, env) {
  const url = new URL(request.url);
  if (url.protocol !== 'https:' || !hosts.has(url.hostname) || url.port || url.username || url.password) return error(404,'Not found');
  if (request.method !== 'GET' && request.method !== 'HEAD') return error(405,'Method not allowed',{Allow:'GET, HEAD'});
  if (!files.has(url.pathname) || url.search) return error(404,'Not found');
  if (!env?.ASSETS?.fetch) return error(503,'Public directory unavailable');
  const assetRequest = new Request(url.href,{method:request.method});
  let response;
  try { response = await env.ASSETS.fetch(assetRequest); } catch { return error(503,'Public directory unavailable'); }
  if (response.status !== 200) return error(503,'Public directory unavailable');
  const headers = new Headers(security);
  headers.set('Content-Type',url.pathname==='/'?'text/html; charset=utf-8':url.pathname.endsWith('.css')?'text/css; charset=utf-8':'image/jpeg');
  return new Response(request.method==='HEAD'?null:response.body,{status:200,headers});
}};
