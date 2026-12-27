import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/control-room/notifications-sw.js',import.meta.url),'utf8');
function worker(){
 const events=new Map(), notifications=[], opened=[];
 const self={addEventListener:(event,handler)=>events.set(event,handler),
 registration:{showNotification:(title,opts)=>{notifications.push({title,opts});return Promise.resolve();}},
 clients:{openWindow:url=>{opened.push(url);return Promise.resolve();}}};
 runInNewContext(source,{self});
 return {events,notifications,opened};
}
test('all supported workflow receipts preserve their generic lock-screen category',async()=>{
 for(const kind of ['Workflow passed','Workflow failed','Workflow recovered','Pull request merged','Deployment succeeded']){
  const w=worker(),title='FCR · '+kind;
  let completion;
  w.events.get('push')({data:{json:()=>({title,tag:'synthetic-id',body:'PRIVATE BODY',url:'https://external.invalid/PRIVATE'})},waitUntil:v=>completion=v});
  await completion;
  assert.equal(w.notifications.length,1);
  const result=w.notifications[0];
  assert.equal(result.title,title,kind);
  assert.equal(result.opts.body,'Open Founder Control Room for evidence.');
  assert.equal(result.opts.tag,'synthetic-id');
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE|external/);
 }
});
test('unknown payloads are generic and untrusted tags do not survive',async()=>{
 const w=worker();let completion;
 w.events.get('push')({data:{json:()=>({title:'PRIVATE TITLE',tag:'https://external.invalid',body:'PRIVATE BODY'})},waitUntil:v=>completion=v});
 await completion;
 assert.equal(w.notifications[0].title,'Founder Control Room');
 assert.equal(w.notifications[0].opts.tag,'fcr-notice');
 assert.doesNotMatch(JSON.stringify(w.notifications),/PRIVATE|external/);
});
test('test notification never claims workflow success and clicks stay on FCR founder feed',async()=>{
 const w=worker();let completion,closed=false;
 w.events.get('push')({data:{json:()=>({title:'FCR · Test notification'})},waitUntil:v=>completion=v});await completion;
 assert.equal(w.notifications[0].opts.body,'This is a test, not a workflow success.');
 w.events.get('notificationclick')({notification:{close:()=>closed=true},waitUntil:v=>completion=v});await completion;
 assert.equal(closed,true);assert.deepEqual(w.opened,['/control-room/notifications']);
 assert.equal(w.events.has('fetch'),false);
});
