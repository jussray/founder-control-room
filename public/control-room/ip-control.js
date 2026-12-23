const el=(id)=>document.getElementById(id);
const workspace=el('workspace'),gate=el('login-gate'),results=el('results'),status=el('status');
const project=el('project');
const get=async(url)=>fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
const validCount=(n)=>Number.isSafeInteger(n)&&n>=0;
function lock(message){workspace.hidden=true;gate.hidden=false;results.hidden=true;el('login-status').textContent=message;el('sign-in').hidden=false;}
async function authenticate(){try{const result=await get('/auth/me');if(!result.ok)throw Error('session');const data=await result.json();const founder=data?.data?.founder??data?.founder;if(!founder||typeof founder.email!=='string'||!founder.email)throw Error('founder');gate.hidden=true;workspace.hidden=false;const slug=new URLSearchParams(location.search).get('project');if(slug&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(slug)){project.value=slug;await refresh(slug);}}catch{lock('Founder session required. Private controls stay closed.');}}
async function refresh(slug){
 results.hidden=true;status.textContent='Checking project grant evidence…';el('refresh').disabled=true;
 try{
  if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(slug))throw Error('invalid');
  const result=await get('/external-use/ip-control/summary?project='+encodeURIComponent(slug));
  if(result.status===401||result.status===403){lock('Founder authorization changed. Sign in again.');return;}
  if(!result.ok){status.textContent=result.status===404?'Registered project not found.':'Grant storage or verification unavailable. No zero count is inferred.';return;}
  const d=await result.json(), b=d?.breakdown;
  if(d.project!==slug||!validCount(d.total)||!validCount(d.breakdownSampleSize)||d.breakdownSampleSize>d.total||!b||![b.controlled,b.independentCopies,b.active,b.suspended,b.revoked,b.pending].every(validCount)||d.executionEnabled!==false)throw Error('unknown');
  for(const [key,value] of Object.entries({total:d.total,controlled:b.controlled,copies:b.independentCopies,active:b.active,suspended:b.suspended,revoked:b.revoked,pending:b.pending}))el(key).textContent=String(value);
  status.textContent=d.breakdownComplete?'Stored grant records read. Provider enforcement unverified.':`Partial breakdown (${d.breakdownSampleSize} of ${d.total} stored grants). No full coverage claim.`;
  results.hidden=false;
 }catch{status.textContent='Grant evidence unavailable; no zero count is inferred.';}finally{el('refresh').disabled=false;}
}
el('lookup').addEventListener('submit',e=>{e.preventDefault();void refresh(project.value.trim());});
void authenticate();
