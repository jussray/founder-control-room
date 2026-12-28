const el=(id)=>document.getElementById(id);
const workspace=el('workspace'),gate=el('login-gate'),results=el('results'),status=el('status');
const project=el('project'), tracker=el('tracker-results');
let grantGeneration=0, trackerGeneration=0;
const get=async(url)=>fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
const validCount=(n)=>Number.isSafeInteger(n)&&n>=0;
const validScopeCounts=(scope)=>scope&&['configured','eligible','completed','excluded','unresolved'].every(k=>validCount(scope[k]))&&scope.configured===scope.eligible+scope.excluded+scope.unresolved&&scope.completed<=scope.eligible;
const validObserved=(value)=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
function validCompletedScope(c,scope){
 // The server supplies provider evidence; UI validates the projected receipt only.
 return validScopeCounts(scope)&&scope.version===1&&scope.registryPersistenceAtomic===false&&
  typeof scope.sourceSha==='string'&&/^[a-f0-9]{40}$/.test(scope.sourceSha)&&
  ['restricted','nonPublic','visibilityUnverified','registrationUnverified'].every(k=>validCount(scope[k]))&&
  scope.excluded===scope.restricted+scope.nonPublic&&scope.unresolved===scope.visibilityUnverified+scope.registrationUnverified&&
  scope.configured>0&&scope.eligible>0&&scope.unresolved===0&&scope.completed===scope.eligible&&
  c.sourceMatchesRuntime===true&&['sent','suppressed','failed'].includes(c.deliveryState)&&
  validObserved(c.scanCompletedAt)&&typeof scope.observedAt==='string'&&Number.isFinite(Date.parse(scope.observedAt))&&
  Date.parse(scope.observedAt)===Date.parse(c.scanCompletedAt);
}
function lock(message){grantGeneration++;trackerGeneration++;workspace.hidden=true;gate.hidden=false;results.hidden=true;tracker.hidden=true;el('login-status').textContent=message;el('sign-in').hidden=false;}
async function authenticate(){try{const result=await get('/auth/me');if(!result.ok)throw Error('session');const data=await result.json();const founder=data?.data?.founder??data?.founder;if(!founder||typeof founder.email!=='string'||!founder.email)throw Error('founder');gate.hidden=true;workspace.hidden=false;await refreshTracker();if(workspace.hidden)return;const slug=new URLSearchParams(location.search).get('project');if(slug&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(slug)){project.value=slug;await refresh(slug);}}catch{lock('Founder session required. Private controls stay closed.');}}
async function refreshTracker(){
 if(workspace.hidden)return;
 const generation=++trackerGeneration;
 tracker.hidden=true;el('tracker-status').textContent='Checking discovery coverage…';el('tracker-refresh').disabled=true;
 for(const id of ['tracker-total','tracker-configured','tracker-eligible','tracker-completed','tracker-excluded','tracker-unresolved'])el(id).textContent='Unknown';
 el('tracker-receipt').textContent='';
 try{
  const response=await get('/external-use/summary');
  if(generation!==trackerGeneration||workspace.hidden)return;
  if(response.status===401||response.status===403){lock('Founder authorization changed. Sign in again.');return;}
  if(!response.ok)throw Error('tracker');
  const d=await response.json(), c=d?.discoveryCoverage, scope=c?.scope;
  if(generation!==trackerGeneration||workspace.hidden)return;
  const labels={unavailable:'Discovery coverage unavailable',unverified:'Discovery coverage unverified',running:'Discovery scan running',stale:'Discovery receipt stale',incomplete:'Discovery coverage incomplete',configured_public_scope_complete:'Configured public discovery scope completed'};
  if(!validCount(d?.total)||!c||!Object.hasOwn(labels,c.state)||c.portfolioComplete!==false||c.licensesVerified!==false)throw Error('unknown');
  if(c.state==='configured_public_scope_complete'&&!validCompletedScope(c,scope))throw Error('inconsistent_completion');
  el('tracker-total').textContent=String(d.total);
  el('tracker-status').textContent=labels[c.state]+'. No portfolio-wide conclusion.';
  if(validScopeCounts(scope)){
   for(const k of ['configured','eligible','completed','excluded','unresolved'])el('tracker-'+k).textContent=String(scope[k]);
  }
  const delivery=['sent','suppressed','failed','running'].includes(c.deliveryState)?c.deliveryState:'unknown';
  const observed=validObserved(c.scanCompletedAt)?c.scanCompletedAt:'unknown';
  el('tracker-receipt').textContent='Scan observed: '+observed+' · Email outcome: '+delivery+' · Runtime source match: '+(c.sourceMatchesRuntime===true?'observed':'unverified');
  tracker.hidden=false;
 }catch{if(generation===trackerGeneration&&!workspace.hidden)el('tracker-status').textContent='Discovery evidence unavailable. No zero or completed scan is inferred.';}finally{if(generation===trackerGeneration)el('tracker-refresh').disabled=false;}
}
async function refresh(slug){
 if(workspace.hidden)return;
 const generation=++grantGeneration;
 results.hidden=true;status.textContent='Checking project grant evidence…';el('refresh').disabled=true;
 try{
  if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(slug))throw Error('invalid');
  const result=await get('/external-use/ip-control/summary?project='+encodeURIComponent(slug));
  if(generation!==grantGeneration||workspace.hidden)return;
  if(result.status===401||result.status===403){lock('Founder authorization changed. Sign in again.');return;}
  if(!result.ok){status.textContent=result.status===404?'Registered project not found.':'Grant storage or verification unavailable. No zero count is inferred.';return;}
  const d=await result.json(), b=d?.breakdown;
  if(generation!==grantGeneration||workspace.hidden)return;
  if(d.project!==slug||!validCount(d.total)||!validCount(d.breakdownSampleSize)||d.breakdownSampleSize>d.total||!b||![b.controlled,b.independentCopies,b.active,b.suspended,b.revoked,b.pending].every(validCount)||d.executionEnabled!==false||d.providerOutcome!=='unverified'||d.breakdownComplete!==(d.breakdownSampleSize===d.total)||b.controlled+b.independentCopies!==d.breakdownSampleSize||b.active+b.suspended+b.revoked+b.pending!==b.controlled)throw Error('unknown');
  for(const [key,value] of Object.entries({total:d.total,controlled:b.controlled,copies:b.independentCopies,active:b.active,suspended:b.suspended,revoked:b.revoked,pending:b.pending}))el(key).textContent=String(value);
  status.textContent=d.breakdownComplete?'Stored grant records read. Provider enforcement and recipient use unverified.':`Partial breakdown (${d.breakdownSampleSize} of ${d.total} stored grants). No full coverage claim.`;
  results.hidden=false;
 }catch{if(generation===grantGeneration&&!workspace.hidden)status.textContent='Grant evidence unavailable; no zero count is inferred.';}finally{if(generation===grantGeneration)el('refresh').disabled=false;}
}
el('tracker-refresh').addEventListener('click',()=>{void refreshTracker();});
el('lookup').addEventListener('submit',e=>{e.preventDefault();void refresh(project.value.trim());});
void authenticate();
