import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const code=readFileSync(new URL('../public/assets/welcome-door.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/welcome.html',import.meta.url),'utf8');
const json='application/json; charset=utf-8', htmlType='text/html';
const response=(status,type,body)=>({status,ok:status>=200&&status<300,headers:{get:()=>type},json:()=>Promise.resolve(body)});
const deny=()=>response(401,json,{success:false,error:{code:'UNAUTHENTICATED'}});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function launch(responses){
  const nodes={},sections=['checking','signed_out','degraded'].map(s=>({dataset:{for:s},hidden:false}));
  const node=id=>nodes[id]??=(id==='door'?{dataset:{},querySelectorAll:()=>sections}:{hidden:false,value:'fixture@example.test',addEventListener:(event,fn)=>{nodes[id].handler=fn},focus(){}});
  const document={body:{dataset:{}},getElementById:node};
  let redirects=[],requests=[],n=0;
  runInNewContext(code,{document,location:{replace:v=>redirects.push(v)},fetch:url=>{requests.push(url);const v=responses[n++];return v instanceof Error?Promise.reject(v):Promise.resolve(v)},setTimeout:()=>0});
  return {nodes,sections,redirects,requests};
}
const submit=(a,id='magic')=>a.nodes[id].handler({preventDefault(){}});
test('JSON session rejection reports no email-delivery proof',async()=>{const a=launch([deny(),deny(),deny()]);await flush();assert.equal(a.nodes.door.dataset.state,'signed_out');assert.match(a.nodes.statusline.textContent,/Email delivery not verified/);});
test('HTML Access rejection is degraded, never signed out',async()=>{const a=launch([response(403,htmlType,{})]);await flush();assert.equal(a.nodes.door.dataset.state,'degraded');assert.equal(a.requests.length,1);});
test('HTML member denial is degraded',async()=>{const a=launch([deny(),response(403,htmlType,{})]);await flush();assert.equal(a.nodes.door.dataset.state,'degraded');});
test('HTML 202 cannot accept founder mail request',async()=>{const a=launch([deny(),deny(),deny(),response(202,htmlType,{})]);await flush();submit(a);await flush();assert.equal(a.nodes.door.dataset.state,'degraded');});
test('malformed JSON 202 cannot accept member mail request',async()=>{const a=launch([deny(),deny(),deny(),response(202,json,{success:true})]);await flush();submit(a,'member-magic');await flush();assert.equal(a.nodes.door.dataset.state,'degraded');});
test('validated JSON 202 reports only conditional delivery',async()=>{const a=launch([deny(),deny(),deny(),response(202,json,{success:true,data:{message:'accepted'}})]);await flush();submit(a);await flush();assert.match(a.nodes.statusline.textContent,/may arrive/);});
test('network uncertainty is described without a claim nothing sent',async()=>{const a=launch([deny(),deny(),deny(),Error('timeout')]);await flush();submit(a);await flush();assert.equal(a.nodes.door.dataset.state,'degraded');assert.doesNotMatch(html,/Nothing was sent\./);assert.match(html,/couldn't confirm sign-in availability or email delivery/);});
test('verified founder redirect stays private',async()=>{const a=launch([response(200,json,{success:true,data:{founder:{email:'fixture@example.test'}}})]);await flush();assert.deepEqual(a.redirects,['/control-room/']);});
test('verified member redirect stays separate',async()=>{const a=launch([deny(),response(200,json,{success:true,data:{member:{}}})]);await flush();assert.deepEqual(a.redirects,['/member/']);});

test('workspace JSON denial completes all three session checks',async()=>{const a=launch([deny(),deny(),deny()]);await flush();assert.deepEqual(a.requests,['/auth/me','/auth/member/me','/workspace/me']);assert.equal(a.nodes.door.dataset.state,'signed_out');});
test('workspace Access HTML rejection stays degraded',async()=>{const a=launch([deny(),deny(),response(403,htmlType,{})]);await flush();assert.equal(a.nodes.door.dataset.state,'degraded');assert.deepEqual(a.redirects,[]);});
test('verified workspace owner enters only workspace app',async()=>{const a=launch([deny(),deny(),response(200,json,{founder:{email:'fixture@example.test',role:'workspace_owner',workspaceId:'1ab23cd4-5ef6-41aa-8123-456789abcdef'}})]);await flush();assert.deepEqual(a.redirects,['/app/']);});
test('workspace owner without workspace assignment stays degraded',async()=>{const a=launch([deny(),deny(),response(200,json,{founder:{email:'fixture@example.test',role:'workspace_owner'}})]);await flush();assert.equal(a.nodes.door.dataset.state,'degraded');assert.deepEqual(a.redirects,[]);});
test('HTML 202 cannot accept workspace sign-in request',async()=>{const a=launch([deny(),deny(),deny(),response(202,htmlType,{})]);await flush();submit(a,'workspace-magic');await flush();assert.doesNotMatch(a.nodes.statusline.textContent,/may arrive/);assert.equal(a.nodes.door.dataset.state,'degraded');});
test('malformed JSON 202 cannot accept workspace sign-in request',async()=>{const a=launch([deny(),deny(),deny(),response(202,json,{success:true})]);await flush();submit(a,'workspace-magic');await flush();assert.doesNotMatch(a.nodes.statusline.textContent,/may arrive/);assert.equal(a.nodes.door.dataset.state,'degraded');});
test('workspace validated 202 confirms request but not delivery',async()=>{const a=launch([deny(),deny(),deny(),response(202,json,{success:true,data:{message:'accepted'}})]);await flush();submit(a,'workspace-magic');await flush();assert.match(a.nodes.statusline.textContent,/may arrive/);assert.equal(a.requests.at(-1),'/auth/workspace/magic-link');});
