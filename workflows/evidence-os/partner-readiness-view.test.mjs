import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { partnerGate } from '../../partner-pilot/partner-pilot.mjs';
import { mountPartnerReadiness } from '../../public/control-room/partner-readiness-view.mjs';

class Node {
  constructor(tag,doc) { this.tag=tag;this.ownerDocument=doc;this.dataset={};this.children=[];this.isConnected=true;this.handlers={};this.attributes={}; }
  append(...children){this.children.push(...children);}
  replaceChildren(){this.children=[];}
  setAttribute(k,v){this.attributes[k]=v;}
  addEventListener(k,fn){this.handlers[k]=fn;}
}
const doc={createElement:tag=>new Node(tag,doc)};
const response=(data,status=200)=>({ok:status===200,redirected:false,
  headers:{get:()=> 'application/json'},json:async()=>data});
const current=()=>({...partnerGate(),adapterState:'not_mounted',customerEvidenceCount:null,evaluatedAt:'2026-12-26T00:00:00.000Z'});
function view(fetcher){
  const root=new Node('main',doc);
  mountPartnerReadiness(root,fetcher);
  const panel=root.children[0], [heading,note,button,status,list]=panel.children;
  return {panel,heading,note,button,status,list};
}
test('actual mounted panel performs explicit same-origin read only and displays gate-produced missing gates',async()=>{
  const calls=[]; const ui=view(async(...args)=>{calls.push(args);return response(current());});
  assert.equal(calls.length,0); assert.match(ui.status.textContent,/Not checked/);
  await ui.button.handlers.click();
  assert.equal(calls.length,1); assert.equal(calls[0][0],'/dashboard/truth/partner-readiness');
  assert.deepEqual(calls[0][1],{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'}});
  assert.match(ui.status.textContent,/Verified customer count unknown/);
  assert.match(ui.status.textContent,/Gate evaluated: 2026-12-26T00:00:00.000Z/);
  assert.equal(ui.list.children.length,12);
  assert.ok(ui.list.children.every(x=>x.textContent.endsWith('unverified')));
  assert.equal(ui.button.disabled,false);
});
test('invalid review, arbitrary input, unauthorized and network errors never render a customer claim',async()=>{
  const bad=[response({...current(),state:'review'}),response({...current(),customerEvidenceCount:0}),
    response({...current(),evaluatedAt:'private@example.invalid'}),
    response({...current(),missing:['private@example.invalid']}),response({},401)];
  for(const value of bad){
    const ui=view(async()=>value);await ui.button.handlers.click();
    assert.match(ui.status.textContent,/unavailable/); assert.equal(ui.list.children.length,0);
    assert.doesNotMatch(ui.status.textContent,/private@example.invalid/);
  }
  const ui=view(async()=>{throw new Error('private@example.invalid')});await ui.button.handlers.click();
  assert.match(ui.status.textContent,/unavailable/);assert.equal(ui.list.children.length,0);
});
test('navigation away discards a late response',async()=>{
  let resolve;const ui=view(()=>new Promise(r=>{resolve=r;}));const running=ui.button.handlers.click();
  ui.panel.isConnected=false;resolve(response(current()));await running;
  assert.equal(ui.list.children.length,0);
});
test('existing evidence inbox mounts both panels and new panel contains no write or persistence',()=>{
  const s=readFileSync(new URL('../../public/control-room/truth-console.js',import.meta.url),'utf8');
  assert.match(s,/activeTruthTab === 'truth-evidence'\) void mountDomainReceiptViewer/);
  assert.match(s,/activeTruthTab === 'truth-evidence'\) mountPartnerReadiness/);
  const m=readFileSync(new URL('../../public/control-room/partner-readiness-view.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(m,/setInterval|setTimeout|localStorage|sessionStorage|innerHTML|method:'POST'/);
});
