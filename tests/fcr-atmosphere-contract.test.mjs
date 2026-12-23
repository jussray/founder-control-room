import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
const from=(p)=>readFileSync(resolve('public',p),'utf8');
test('the FCR public, entry, member, and owned working pages load the same scoped design layer',()=>{
 const html=['index.html','welcome.html','work.html','about.html','services.html','faq.html','support.html','delivery.html','juss-rayy/index.html','member/index.html',
  ...readdirSync(resolve('public/control-room'),{recursive:true}).filter(x=>x.endsWith('.html')).map(x=>'control-room/'+x)];
 for(const file of html){
  const h=from(file);assert.match(h,/<body data-fcr-atmosphere="(?:public|entry|workspace)"/,file);
  assert.equal((h.match(/assets\/fcr-atmosphere\.css/g)??[]).length,1,file);
 }
});
test('public and entry retain real destinations, unchanged authentication fields, and opt-in motion controls',()=>{
 const h=from('index.html'),w=from('welcome.html'),css=from('assets/fcr-atmosphere.css'),js=from('assets/fcr-atmosphere.js');
 assert.match(h,/href="\/welcome" data-auth-open="signup"/);
 assert.match(h,/href="\/work.html">Explore Founders/);
 assert.match(w,/data-session-url="\/auth\/me"/);
 assert.match(w,/data-magic-url="\/auth\/magic-link"/);
 assert.match(w,/data-member-magic-url="\/auth\/member\/magic-link"/);
 assert.match(w,/id="member-magic"/);
 assert.match(w,/id="magic"/);
 assert.match(w,/href="\/auth\/google"/);
 assert.match(w,/src="\/assets\/welcome-door.js"/);
 for(const screen of [h,w])assert.match(screen,/type="button" data-fcr-scene-motion hidden/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/prefers-reduced-transparency:reduce/);
 assert.doesNotMatch(js,/\b(?:fetch|localStorage|sessionStorage|cookie)\s*[.(=]/);
});

test('the welcome panorama is optional and uses the existing FCR scene',()=>{
 const welcome=from('welcome.html'), css=from('assets/fcr-atmosphere.css'), js=from('assets/fcr-atmosphere.js');
 assert.match(welcome,/<dialog[^>]+id="fcr-vista"/);
 assert.match(welcome,/data-fcr-open-vista hidden/);
 assert.match(welcome,/<img src="\/assets\/front-door\/hero-peak\.jpg"/);
 assert.match(welcome,/<form method="dialog"><button[^>]+>Back to sign-in/);
 assert.match(css,/\.fcr-vista-dialog img\{[^}]*object-fit:contain/);
 assert.match(js,/panorama\.showModal\(\)/);
});
test('the Help page opens the member inbox and messaging never leaves the current origin',()=>{
 const support=from('support.html'), member=from('member/index.html'), inbox=from('control-room/support-inbox.html'), js=from('assets/fcr-support.js');
 assert.match(support,/href="\/member\/#messages"/);
 assert.doesNotMatch(support,/mailto:/);
 assert.match(member,/data-fcr-support="member"/);
 assert.match(inbox,/data-fcr-support="founder"/);
 assert.match(inbox,/name="robots" content="noindex,nofollow"/);
 assert.match(js,/window\.addEventListener\('fcr-member-ready'/);
 assert.match(js,/cache: 'no-store', credentials: 'same-origin', redirect: 'error'/);
 assert.match(js,/body\.textContent = m\.body/);
 assert.doesNotMatch(js,/localStorage|sessionStorage|document\.cookie|sendBeacon|WebSocket|innerHTML|https?:\/\//);
});
