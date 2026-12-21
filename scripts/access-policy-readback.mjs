import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const idOk=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const mailOk=v=>typeof v==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const consumer=new Set(['gmail.com','outlook.com','hotmail.com','yahoo.com','icloud.com']);
export function assess({apps,reusable}){
 if(!Array.isArray(apps)||!Array.isArray(reusable))throw Error('INVALID_INVENTORY');
 const findings=[];const seen=new Set();
 function inspect(p,appId){
  if(!idOk(p?.id)||!['allow','deny','bypass','non_identity'].includes(p.decision)||!Array.isArray(p.include)||!p.include.length)throw Error('INVALID_POLICY');
  const selector=rule=>rule&&typeof rule==='object'&&!Array.isArray(rule)&&Object.keys(rule).length===1;
  if(!p.include.every(selector)||[p.require,p.exclude].some(list=>list!==undefined&&(!Array.isArray(list)||!list.every(selector))))throw Error('INVALID_POLICY_RULES');
  const key=(appId===null?'reusable':'application:'+appId)+':'+p.id;if(seen.has(key))throw Error('DUPLICATE_POLICY');seen.add(key);
  const add=kind=>findings.push({appId,policyId:p.id,kind});
  if(p.decision!=='deny'&&p.include.some(x=>Object.hasOwn(x,'everyone'))){
   if(p.decision==='non_identity')add('service_auth_everyone_review');
   else if((p.require?.length??0)||(p.exclude?.length??0))add('conditional_'+p.decision+'_everyone_review');
   else add('unrestricted_'+p.decision);
  }
  if(p.include.some(x=>Object.hasOwn(x,'email')&&!mailOk(x.email?.email)))add('malformed_email');
  if(appId===null&&p.decision==='allow'&&p.app_count===0&&p.include.some(x=>consumer.has(x.email_domain?.domain?.toLowerCase())))add('unused_consumer_domain');
 }
 const ids=new Set();for(const a of apps){if(!idOk(a?.id)||ids.has(a.id)||!Array.isArray(a.policies))throw Error('INVALID_APPLICATION');ids.add(a.id);for(const p of a.policies)inspect(p,a.id);}
 for(const p of reusable)inspect(p,null);
 findings.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 return {schema:'fcr/access-policy-readback@v1',scope:'listed-policy-conditions-only',status:findings.length?'review_required':'no_listed_conditions',appCount:apps.length,reusableCount:reusable.length,findings,canClose:false,canAuthorizeMutation:false,containsCredentials:false};
}
export async function observe({account,token,subject,fetcher=fetch}){
 validateSubject(subject);
 const {repository,sha,runId,attempt}=subject;
 const boundSubject={repository,sha,runId,attempt};
 if(!/^[a-f0-9]{32}$/.test(account??'')||!token||/[^\x21-\x7e]/.test(token))throw Error('READBACK_CONFIG_INVALID');
 const base=`https://api.cloudflare.com/client/v4/accounts/${account}/access/`;
 async function list(path){const all=[];let expectedPages,expectedCount;for(let page=1;page<=100;page++){
  const url=new URL(path,base);url.searchParams.set('page',String(page));url.searchParams.set('per_page','100');
  const res=await fetcher(url.toString(),{method:'GET',headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error('READBACK_HTTP_'+res.status);const b=await res.json(),i=b.result_info;
  if(b.success!==true||!Array.isArray(b.result)||i?.page!==page||!Number.isInteger(i.total_pages)||i.total_pages<0||!Number.isInteger(i.total_count)||i.total_count<0)throw Error('READBACK_INCOMPLETE');
  if((i.total_pages===0&&(i.total_count!==0||b.result.length!==0))||b.result.length>100||(i.count!==undefined&&i.count!==b.result.length)||(!b.result.length&&page<i.total_pages))throw Error('READBACK_INCOMPLETE');
  if(page===1){expectedPages=i.total_pages;expectedCount=i.total_count;}if(i.total_pages!==expectedPages||i.total_count!==expectedCount)throw Error('READBACK_CHANGED');all.push(...b.result);
  if(page>=expectedPages){if(all.length!==expectedCount)throw Error('READBACK_INCOMPLETE');return all;}
 }throw Error('READBACK_PAGE_LIMIT');}
 const [apps,reusable]=await Promise.all([list('apps'),list('policies')]);
 const ids=apps.map(a=>a?.id);
 if(!ids.every(idOk)||new Set(ids).size!==ids.length)throw Error('INVALID_APPLICATION');
 const hydrated=[];
 for(let n=0;n<ids.length;n+=5) {
  hydrated.push(...await Promise.all(ids.slice(n,n+5).map(async id=>({id,policies:await list(`apps/${id}/policies`)}))));
 }
 const receipt={...assess({apps:hydrated,reusable}),subject:boundSubject,observedAt:new Date().toISOString()};
 return {...receipt,digest:'sha256:'+createHash('sha256').update(JSON.stringify(receipt)).digest('hex')};
}
function validateSubject(subject){
 if(!subject||typeof subject!=='object'||Array.isArray(subject))throw Error('READBACK_SUBJECT_INVALID');
 const {repository,sha,runId,attempt}=subject;
 if(repository!=='jussray/founder-control-room'||typeof sha!=='string'||!(/^[a-f0-9]{40}$/).test(sha)||/^0+$/.test(sha)||
    typeof runId!=='string'||!(/^[1-9][0-9]*$/).test(runId)||typeof attempt!=='string'||!(/^[1-9][0-9]*$/).test(attempt))throw Error('READBACK_SUBJECT_INVALID');
}
const findingKinds=new Set(['service_auth_everyone_review','conditional_allow_everyone_review','conditional_bypass_everyone_review','unrestricted_allow','unrestricted_bypass','malformed_email','unused_consumer_domain']);
function validateReceipt(receipt){
 if(!receipt||typeof receipt!=='object'||Array.isArray(receipt))throw Error('READBACK_RECEIPT_INVALID');
 const {digest,...data}=receipt;
 const countOk=v=>Number.isSafeInteger(v)&&v>=0;
 if(data.schema!=='fcr/access-policy-readback@v1'||data.scope!=='listed-policy-conditions-only'||
    data.canClose!==false||data.canAuthorizeMutation!==false||data.containsCredentials!==false||
    !countOk(data.appCount)||!countOk(data.reusableCount)||!Array.isArray(data.findings)||
    data.status!==(data.findings.length?'review_required':'no_listed_conditions')||
    !data.findings.every(f=>f&&idOk(f.policyId)&&(f.appId===null||idOk(f.appId))&&findingKinds.has(f.kind))||
    typeof data.observedAt!=='string'||!Number.isFinite(Date.parse(data.observedAt))||new Date(data.observedAt).toISOString()!==data.observedAt||
    digest!=='sha256:'+createHash('sha256').update(JSON.stringify(data)).digest('hex'))throw Error('READBACK_RECEIPT_INVALID');
}
export function summarize(receipt,subject){
 validateSubject(subject);validateReceipt(receipt);
 if(!receipt.subject||['repository','sha','runId','attempt'].some(key=>receipt.subject[key]!==subject[key]))throw Error('READBACK_SUBJECT_MISMATCH');
 const {repository,sha,runId,attempt}=subject;
 const counts=Object.create(null);
 for(const finding of receipt.findings) counts[finding.kind]=(counts[finding.kind]??0)+1;
 return {schema:receipt.schema,repository,sha,environment:'production-read-only',
  check:'access-policy-readback',runId,attempt,observedAt:receipt.observedAt,scope:receipt.scope,
  status:receipt.status,appCount:receipt.appCount,reusableCount:receipt.reusableCount,
  findingCounts:counts,observationDigest:receipt.digest,canClose:false,canAuthorizeMutation:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const options={repository:process.env.GITHUB_REPOSITORY,sha:process.env.GITHUB_SHA,
   runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT};
  if(process.env.GITHUB_REF!=='refs/heads/main')throw Error('READBACK_MAIN_REQUIRED');
  // Validate the exact workflow subject before any provider requests.
  validateSubject(options);
  const receipt=await observe({account:process.env.CF_ACCOUNT_ID,token:process.env.CF_ACCESS_READ_TOKEN,subject:options});
  console.log(JSON.stringify(summarize(receipt,options),null,2));
  if(receipt.status!=='no_listed_conditions')process.exitCode=1;
 } catch{console.error('Access readback blocked; no closure or mutation authorized.');process.exitCode=2;}
}
