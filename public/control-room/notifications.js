const byId = id => document.getElementById(id);
const state=byId('state'), device=byId('device'), operation=byId('operation');
const enable=byId('enable'), disable=byId('disable'), test=byId('test');
let config, registration, busy=false;
const labels={workflow_passed:'Workflow passed',workflow_failed:'Workflow failed',workflow_recovered:'Workflow recovered',pull_request_merged:'Pull request merged',deployment_succeeded:'Deployment succeeded'};
async function api(path, body) {
  const response=await fetch('/founder-notifications/'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(response.status===401||response.status===403)throw new Error('Sign in again to continue.');
  if(!response.ok)throw new Error('Request unavailable ('+response.status+').');
  return response.json();
}
// Never persist founder glance data. Clear while hidden and before every read;
// generation fencing prevents delayed requests from repopulating a hidden page.
let glanceGeneration=0;
const glanceFields=['review','deployed','passed','failed','recovered'];
function clearGlance(message){
  glanceGeneration++;byId('glance-values').hidden=true;
  for(const field of glanceFields)byId('glance-'+field).textContent='—';
  byId('glance-status').textContent=message;
}
const validCount=(n,limit)=>Number.isInteger(n)&&n>=0&&n<=limit;
async function refreshGlance(){
  clearGlance('Checking latest observed records…');const generation=glanceGeneration;
  if(document.hidden||byId('panel').hidden)return;
  try{
    const result=await api('glance');
    if(generation!==glanceGeneration||document.hidden)return;
    const m=result?.missions,c=result?.ci,at=new Date(result?.observedAt);
    if(result?.schema!=='fcr/founder-glance@1'||result.releaseAuthority!==false||m?.limit!==200||c?.limit!==50||
      !validCount(m.observed,200)||!validCount(m.inReview,m.observed)||!validCount(m.deployed,m.observed)||
      !validCount(c.observed,50)||!validCount(c.passed,c.observed)||!validCount(c.failed,c.observed)||!validCount(c.recovered,c.observed)||
      !Number.isFinite(at.getTime()))throw new Error('Glance unavailable.');
    const values=[m.inReview,m.deployed,c.passed,c.failed,c.recovered];
    for(let i=0;i<glanceFields.length;i++)byId('glance-'+glanceFields[i]).textContent=String(values[i]);
    byId('glance-status').textContent='Read '+at.toLocaleString()+' · '+m.observed+' recent mission rows, '+c.observed+' notification rows.';
    byId('glance-values').hidden=false;
  }catch{if(generation===glanceGeneration)clearGlance('Glance unavailable. Sign in and refresh.');}
}
byId('refresh-glance').addEventListener('click',()=>void refreshGlance());
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearGlance('Hidden for privacy.');clearFeed();}else if(!byId('panel').hidden){void refreshGlance();void feed().catch(()=>{});}});
window.addEventListener('pagehide',()=>{clearGlance('Hidden for privacy.');clearFeed();});
window.addEventListener('pageshow',event=>{if(event.persisted&&!byId('panel').hidden){void refreshGlance();void feed().catch(()=>{});}});
setInterval(()=>{if(!document.hidden&&!byId('panel').hidden)void refreshGlance();},60000);
function link(value) {
  try { const u=new URL(value);return u.protocol==='https:'&&u.hostname==='github.com'&&!u.username&&!u.password&&!u.port?u.href:null; }catch{return null;}
}
let feedGeneration=0;
function clearFeed(){feedGeneration++;byId('events').replaceChildren();}
async function feed(){
  clearFeed();const generation=feedGeneration;if(document.hidden||byId('panel').hidden)return;
  const result=await api('feed');if(generation!==feedGeneration||document.hidden)return;const list=byId('events');
  for(const item of result.events||[]){
    const intent=item.intent||{};const row=document.createElement('li');
    const label=document.createElement('strong');label.textContent=(labels[intent.kind]||'Observed event')+' · '+(intent.repository||'Repository');row.append(label);
    const metadata=document.createElement('small');metadata.textContent=[intent.workflowName,intent.branch,intent.environment,intent.commitSha,item.occurredAt].filter(Boolean).join(' · ');row.append(metadata);
    const deliveries=(result.deliveries||[]).filter(d=>d.event_id===item.id);
    const receipt=document.createElement('small');receipt.textContent=deliveries.length?deliveries.map(d=>d.state==='provider_accepted'?'Provider accepted (device unverified)':d.state).join(', '):'No delivery receipt';row.append(receipt);
    const href=link(intent.evidenceUrl);if(href){const a=document.createElement('a');a.href=href;a.textContent='Open evidence';a.rel='noreferrer';row.append(a);}
    list.append(row);
  }
  if(!list.children.length){const li=document.createElement('li');li.textContent='No notification receipts observed yet.';list.append(li);}
}
function decodeKey(key){const s=key.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(s+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));}
async function current(){return registration?.pushManager.getSubscription();}
async function buttons(){
  const subscription=await current();
  enable.disabled=busy||!config?.enabled||!registration||Notification.permission==='denied';
  test.disabled=busy||!config?.enabled||!subscription;
  disable.disabled=busy||!subscription;
  device.textContent=subscription?'Browser subscription exists. Use Send test to check provider acceptance.':config?.enabled?'No browser subscription on this device.':'Push is not enabled on the server.';
}
async function execute(action){
  if(busy)return;busy=true;enable.disabled=test.disabled=disable.disabled=true;operation.textContent='Processing…';
  try{await action();}catch(e){operation.textContent=e.message||'Request failed.';}finally{busy=false;await buttons();}
}
enable.addEventListener('click',()=>execute(async()=>{
  // The permission prompt must be initiated from the founder's own tap.
  const permission=await Notification.requestPermission();if(permission!=='granted')throw new Error('Notification permission was not granted.');
  const subscription=(await current())||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeKey(config.publicKey)});
  await api('subscribe',subscription.toJSON());operation.textContent='Device registered. Send a test to check the delivery path.';
}));
test.addEventListener('click',()=>execute(async()=>{const subscription=await current();if(!subscription)throw new Error('Enable notifications first.');const result=await api('test',subscription.toJSON());operation.textContent=result.providerAccepted?'Provider accepted the test. Check your phone; display is not yet verified.':'Test not accepted.';}));
disable.addEventListener('click',()=>execute(async()=>{const subscription=await current();if(!subscription)return;await api('unsubscribe',subscription.toJSON());await subscription.unsubscribe();operation.textContent='Server subscription revoked.';}));
byId('refresh').addEventListener('click',()=>feed().catch(e=>{operation.textContent=e.message;}));
(async()=>{try{config=await api('config');byId('panel').hidden=false;state.textContent='Founder session verified.';void refreshGlance();await feed();if(!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window)){device.textContent='Web Push is unavailable. On iPhone, add this page to the Home Screen and open it from there.';return;}registration=await navigator.serviceWorker.register('/control-room/notifications-sw.js',{scope:'/control-room/notifications'});await navigator.serviceWorker.ready;await buttons();}catch(e){state.textContent=e.message||'Founder notification service unavailable.';byId('signin').hidden=false;}})();
