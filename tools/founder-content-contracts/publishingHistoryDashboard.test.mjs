import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../../public/control-room/content-manager-lifecycle.js',import.meta.url),'utf8');
class Node {
 constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.events={};this.textContent='';this.disabled=false;}
 querySelector(sel){return this.children.find(n=>sel==='[data-history-coverage]'&&n.dataset.historyCoverage)||null;}
 querySelectorAll(){return [];}
 append(...nodes){this.children.push(...nodes);}
 prepend(...nodes){this.children.unshift(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 addEventListener(name,fn){this.events[name]=fn;}
 setAttribute(name,v){this.attrs[name]=v;}
}
const find=(node,key)=>node.dataset[key]!==undefined?node:node.children.map(n=>find(n,key)).find(Boolean);
const text=node=>[node.textContent,...node.children.map(text)].join(' ');
const coverage={contract:'fcr/founder-content-history-coverage@v1',evidenceSource:'EXISTING_FCR_LEDGER_SAMPLE',sampleState:'BELOW_LIMIT',sampleLimit:200,sampledRows:4,uniqueReceiptIdentities:3,repeatedReceiptRows:1,ineligibleRows:0,conflictingReceiptIdentities:0,payloadHashMatchCandidateGroups:1,byPlatform:{linkedin:3},providerCompleteness:'UNKNOWN',externalPublicationVerification:'UNKNOWN',originalAuthor:'UNKNOWN',authorizesPublication:false,authorizesDeletion:false,authorizesExternalSharing:false};
function setup(protocol='https:',history=async()=>({ok:true,status:200,json:async()=>({ok:true,coverage})})){
 const root=new Node(),calls=[],events={};
 const document={querySelector:sel=>sel==='[data-lifecycle-control-plane]'?root:null,createElement:tag=>new Node(tag)};
 const window={addEventListener:(k,fn)=>events[k]=fn};
 vm.runInNewContext(source,{document,window,location:{protocol},fetch:async(url,options)=>{calls.push({url,options});if(url.endsWith('/history/coverage'))return history();return {ok:true,status:200,json:async()=>({posts:[],providerAdapters:[]})};}});
 return {root,calls,events,card:find(root,'historyCoverage'),button:find(root,'historyRefresh'),summary:find(root,'historySummary')};
}
test('private history card is opt-in, same-origin and explicitly bounded',async()=>{
 const r=setup();assert.ok(r.card);assert.equal(r.calls.filter(c=>c.url.endsWith('/history/coverage')).length,0);
 await r.button.events.click();
 const call=r.calls.find(c=>c.url.endsWith('/history/coverage'));
 assert.equal(call.options.credentials,'same-origin');assert.equal(call.options.cache,'no-store');assert.equal(call.options.method,'GET');
 assert.match(text(r.summary),/3/);assert.match(text(r.card),/UNKNOWN/);assert.match(text(r.card),/200/);assert.doesNotMatch(text(r.card),/Complete provider history/);
});
test('unavailable and malformed results clear old counts rather than claiming zero or success',async()=>{
 let result={ok:true,status:200,json:async()=>({ok:true,coverage})};
 const r=setup('https:',async()=>result);
 await r.button.events.click();assert.match(text(r.summary),/Unique receipt identities/);
 result={ok:false,status:401,json:async()=>({code:'SECRET_ERROR'})};await r.button.events.click();
 assert.doesNotMatch(text(r.summary),/Unique receipt identities|SECRET_ERROR/);assert.match(text(r.card),/UNKNOWN/);
 result={ok:true,status:200,json:async()=>({ok:true,coverage:{...coverage,providerCompleteness:'COMPLETE'}})};await r.button.events.click();
 assert.doesNotMatch(text(r.summary),/Unique receipt identities/);
});
test('static preview never fetches history and shows unknown',async()=>{
 const r=setup('file:');assert.equal(r.button.disabled,true);assert.match(text(r.card),/UNKNOWN/);assert.equal(r.calls.length,0);
});
test('page hide clears private aggregate and invalidates an in-flight response',async()=>{
 let finish;const r=setup('https:',()=>new Promise(resolve=>{finish=resolve;}));
 const pending=r.button.events.click();r.events.pagehide();finish({ok:true,status:200,json:async()=>({ok:true,coverage})});await pending;
 assert.doesNotMatch(text(r.summary),/Unique receipt identities/);assert.match(text(r.card),/UNKNOWN/);
});
