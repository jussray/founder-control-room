import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../../../../public/control-room/notifications.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../../../../public/control-room/notifications.html',import.meta.url),'utf8');
const valid={schema:'fcr/founder-glance@1',observedAt:'2026-12-27T00:00:00.000Z',missions:{observed:3,inReview:1,deployed:1,limit:200},ci:{observed:3,passed:1,failed:1,recovered:1,limit:50},business:'unavailable',releaseAuthority:false};
function fixture(configStatus=200){
 const nodes=new Map(), listeners=new Map(), calls=[]; const node=id=>{if(!nodes.has(id))nodes.set(id,{hidden:id==='panel'||id==='glance-values',textContent:'',children:[],addEventListener(){},replaceChildren(){this.children=[]},append(value){this.children.push(value)}});return nodes.get(id)};
 const document={hidden:false,getElementById:node,createElement:()=>node('created'),addEventListener:(kind,fn)=>listeners.set(kind,fn)};
 const window={addEventListener:(kind,fn)=>listeners.set(kind,fn)};
 let response=()=>Promise.resolve({ok:true,status:200,json:async()=>valid});
 let feedResponse=()=>Promise.resolve({ok:true,status:200,json:async()=>({events:[]})});
 const fetch=async(url,opts)=>{calls.push({url,opts});if(url.endsWith('/config'))return {ok:configStatus===200,status:configStatus,json:async()=>({enabled:false})};if(url.endsWith('/feed'))return feedResponse();return response()};
 const context=vm.createContext({document,window,navigator:{},fetch,setInterval:()=>0,URL,Date});vm.runInContext(source,context);return {node,document,listeners,calls,run:()=>vm.runInContext('refreshGlance()',context),respond:fn=>{response=fn},respondFeed:fn=>{feedResponse=fn},runFeed:()=>vm.runInContext('feed()',context)};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('guest config denial never reads owner glance; only fixed protected same-origin deep links',async()=>{const f=fixture(403);await settle();assert.equal(f.node('panel').hidden,true);assert.equal(f.calls.some(x=>x.url.endsWith('/glance')),false);assert.match(html,/href="\/control-room\/\?screen=control&amp;view=work"/);assert.match(html,/href="\/control-room\/\?screen=proof&amp;view=activity"/);assert.doesNotMatch(source,/localStorage|sessionStorage|caches\.open|document\.cookie/);});
test('owner-glance counts are cleared on hide, stale response, invalid result and unauthorized refresh',async()=>{const f=fixture();await settle();assert.equal(f.node('glance-review').textContent,'1');assert.equal(f.node('glance-values').hidden,false);const request=f.calls.find(x=>x.url.endsWith('/glance'));assert.equal(request.opts.method,'GET');assert.equal(request.opts.credentials,'same-origin');assert.equal(request.opts.cache,'no-store');
 let release;f.respond(()=>new Promise(resolve=>{release=resolve}));const pending=f.run();f.document.hidden=true;f.listeners.get('visibilitychange')();release({ok:true,status:200,json:async()=>valid});await pending;assert.equal(f.node('glance-values').hidden,true);assert.equal(f.node('glance-review').textContent,'—');
 f.document.hidden=false;f.respond(async()=>({ok:true,status:200,json:async()=>({...valid,releaseAuthority:true})}));await f.run();assert.equal(f.node('glance-values').hidden,true);f.respond(async()=>({ok:false,status:401,json:async()=>({})}));await f.run();assert.equal(f.node('glance-review').textContent,'—');assert.match(f.node('glance-status').textContent,/unavailable/i);});

test('private feed clears before reads and an in-flight response cannot repopulate a hidden screen',async()=>{const f=fixture();await settle();f.respondFeed(async()=>({ok:true,status:200,json:async()=>({events:[{id:'id',intent:{kind:'workflow_passed',repository:'private/repo'}}]})}));await f.runFeed();assert.equal(f.node('events').children.length,1);
 let release;f.respondFeed(()=>new Promise(resolve=>{release=resolve}));const pending=f.runFeed();assert.equal(f.node('events').children.length,0);f.document.hidden=true;f.listeners.get('visibilitychange')();release({ok:true,status:200,json:async()=>({events:[{id:'late',intent:{kind:'workflow_failed',repository:'private/late'}}]})});await pending;assert.equal(f.node('events').children.length,0);f.document.hidden=false;f.respondFeed(async()=>({ok:false,status:403,json:async()=>({})}));await assert.rejects(f.runFeed());assert.equal(f.node('events').children.length,0)});
