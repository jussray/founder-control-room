import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
const hash = s => createHash('sha256').update(s).digest('hex');
const id = s => typeof s === 'string' && /^[a-z0-9_-]{1,128}$/i.test(s);
const sha = s => typeof s === 'string' && /^[a-f0-9]{40}$/.test(s) ? s : null;
const states = new Set(['success','fail','skipped','cancelled','terminated']);
export function classifyLog(lines) {
  const text = lines.join('\n');
  if (/aborting the upload operation because of conflicts|last updated via the script API/i.test(text)) return 'DEPLOYMENT_AUTHORITY_CONFLICT';
  if (/cannot apply new-sqlite-class migration|code:\s*10074/i.test(text)) return 'DURABLE_OBJECT_MIGRATION_CONFLICT';
  if (/detected framework.*cannot be automatically configured/i.test(text)) return 'FRAMEWORK_ADAPTER_MISSING';
  if (/could not detect a directory containing static files/i.test(text)) return 'ASSET_SOURCE_MISSING';
  if (/prettier\/prettier|eslint.*error/i.test(text)) return 'LINT_FAILURE';
  if (/ERR_ASSERTION|\bnot ok\b/i.test(text)) return 'TEST_FAILURE';
  return 'UNCLASSIFIED_FAILURE';
}
export function classifyBuild(b, triggers) {
  if (!b) return triggers === null ? 'UNKNOWN_TRIGGER_READ' : triggers.length ? 'TRIGGER_WITHOUT_BUILD' : 'NO_NATIVE_BUILD_TRIGGER';
  if (!id(b.build_uuid)) return 'UNKNOWN_BUILD_IDENTITY';
  if (['queued','initializing','running'].includes(b.status) && b.build_outcome == null) return 'PENDING';
  if (b.status !== 'stopped' || !states.has(b.build_outcome)) return 'UNKNOWN_BUILD_STATE';
  return b.build_outcome === 'success' ? (sha(b.build_trigger_metadata?.commit_hash) ? 'BUILD_SUCCEEDED' : 'UNKNOWN_BUILD_COMMIT') : b.build_outcome.toUpperCase();
}
export async function audit(request, {now = () => new Date().toISOString(), maxPages=100, maxLogPages=20} = {}) {
  const seen = new Set(), names = new Set(), workers=[];
  let inventoryComplete=false;
  for (let page=1; page<=maxPages; page++) {
    const r=await request('/workers/scripts',{page,per_page:100});
    if (!Array.isArray(r.result)) throw Error('INVALID_WORKER_INVENTORY');
    for(const w of r.result){if(!id(w.id)||!id(w.tag)||(seen.has(w.tag)||names.has(w.id)))throw Error('INVALID_OR_DUPLICATE_WORKER_IDENTITY'); seen.add(w.tag);names.add(w.id);workers.push(w);}
    const info=r.result_info;
    if (!info || (Number.isSafeInteger(info.total_pages) && page>=info.total_pages)) {inventoryComplete=true;break;}
    if(!Number.isSafeInteger(info.total_pages)||info.total_pages<page)throw Error('INVALID_PAGINATION');
  }
  if(!inventoryComplete)throw Error('INCOMPLETE_WORKER_INVENTORY');
  const rows=[];
  for(let i=0;i<workers.length;i+=20){
    const batch=workers.slice(i,i+20);let builds=null;
    try{const r=await request('/builds/builds/latest',{external_script_ids:batch.map(w=>w.tag).join(',')});if(r.result?.builds&&typeof r.result.builds==='object'&&!Array.isArray(r.result.builds))builds=r.result.builds;}catch{}
    for(let j=0;j<batch.length;j+=8){const chunk=await Promise.all(batch.slice(j,j+8).map(async w=>{const b=builds?.[w.tag]??null;let triggers=null;
      try{const t=await request('/builds/workers/'+w.tag+'/triggers');if(Array.isArray(t.result))triggers=t.result;}catch{}
      const state=builds===null?'UNKNOWN_BUILD_READ':classifyBuild(b,triggers);
      const row={worker:w.id,scriptTag:w.tag,observedDeploymentSource:id(w.last_deployed_from)?w.last_deployed_from:null,state,buildId:id(b?.build_uuid)?b.build_uuid:null,buildCommit:sha(b?.build_trigger_metadata?.commit_hash),triggerCount:triggers?.length??null,sourceCandidates:triggers?.map(t=>({owner:id(t.repo_connection?.provider_account_name)?t.repo_connection.provider_account_name:null,repo:id(t.repo_connection?.repo_name)?t.repo_connection.repo_name:null,triggerId:id(t.trigger_uuid)?t.trigger_uuid:null}))??[],productionVerified:false,canonicalSourceVerified:false,repairAuthorized:false};
      if(state==='FAIL'){
        let lines=[],cursor,complete=false;const cursors=new Set();
        try{for(let p=0;p<maxLogPages;p++){const r=await request('/builds/builds/'+row.buildId+'/logs',cursor?{cursor}:{});const l=r.result;if(!Array.isArray(l?.lines))break;lines.push(...l.lines.map(x=>Array.isArray(x)&&typeof x[1]==='string'?x[1]:''));if(!l.truncated){complete=true;break;}if(typeof l.cursor!=='string'||!l.cursor||cursors.has(l.cursor))break;cursors.add(l.cursor);cursor=l.cursor;}}catch{}
        row.failureClass=complete?classifyLog(lines):'INCOMPLETE_FAILURE_LOG';row.logsComplete=complete;row.dedupKey=hash(JSON.stringify([w.tag,row.buildId]));
      }
      return row;
    }));rows.push(...chunk);}
  }
  const counts={};for(const r of rows)counts[r.state]=(counts[r.state]??0)+1;
  const complete=rows.every(r=>!r.state.startsWith('UNKNOWN')&&r.triggerCount!==null&&(r.state!=='FAIL'||r.logsComplete));
  return {schema:'juss/cloudflare-portfolio-build-audit@v1',observedAt:now(),inventoryComplete:true,observationComplete:complete,total:rows.length,counts,unresolved:rows.filter(r=>r.state!=='BUILD_SUCCEEDED'||r.triggerCount===null).length,productionVerified:false,mutationAuthorized:false,workers:rows};
}
export function client(account,token,fetcher=fetch){
  if(!/^[a-f0-9]{32}$/i.test(account??'')||typeof token!=='string'||!token||token===account||/\s/.test(token)||/[^\x21-\x7e]/.test(token)||/^(?:cfat_|cfk_|["'])/.test(token))throw Error('READ_CREDENTIAL_UNAVAILABLE_OR_INVALID');
  return async(path,query={})=>{const url=new URL('https://api.cloudflare.com/client/v4/accounts/'+account+path);for(const [k,v] of Object.entries(query))url.searchParams.set(k,String(v));const res=await fetcher(url,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(20000)});if(!res.ok)throw Error('PROVIDER_HTTP_'+res.status);const body=await res.json();if(body.success!==true)throw Error('PROVIDER_READ_FAILED');return body;};
}
export function publicSummary(receipt){return {schema:'juss/cloudflare-portfolio-build-summary@v1',observedAt:receipt.observedAt,auditCodeSha:receipt.auditCodeSha??null,inventoryComplete:receipt.inventoryComplete===true,observationComplete:receipt.observationComplete===true,total:receipt.total??null,counts:receipt.counts??null,unresolved:receipt.unresolved??null,productionVerified:false,mutationAuthorized:false};}
async function main(){const out='artifacts/cloudflare-portfolio-build-audit/receipt.json';await mkdir('artifacts/cloudflare-portfolio-build-audit',{recursive:true});let receipt;try{receipt=await audit(client(process.env.CF_ACCOUNT_ID,process.env.CF_API_TOKEN));receipt.auditCodeSha=sha(process.env.GITHUB_SHA);}catch{receipt={schema:'juss/cloudflare-portfolio-build-audit@v1',observedAt:new Date().toISOString(),inventoryComplete:false,observationComplete:false,productionVerified:false,mutationAuthorized:false,error:'AUDIT_BLOCKED_OR_INCOMPLETE'};}await writeFile(out,JSON.stringify(receipt,null,2)+'\n');const summary=publicSummary(receipt);await writeFile('artifacts/cloudflare-portfolio-build-audit/public-summary.json',JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify(summary));if(!receipt.observationComplete||receipt.unresolved!==0)process.exitCode=1;}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
