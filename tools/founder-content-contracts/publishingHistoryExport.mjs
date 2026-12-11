import { createHash } from 'node:crypto';
import { collectPublishingHistory, reconcilePublishingHistory } from './publishingHistory.mjs';

const identityPattern=/^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,239}$/;
function scopeKey(s) {
  if (!s || !['owner','provider','platform','account'].every(k=>typeof s[k]==='string' && identityPattern.test(s[k]))) throw new Error('invalid scope');
  return JSON.stringify([s.owner,s.provider,s.platform,s.account]);
}
const recordKey=(s,id)=>JSON.stringify([scopeKey(s),id]);
const normalized=text=>text.normalize('NFC').replace(/\s+/gu,' ').trim();
const hash=text=>createHash('sha256').update(text).digest('hex');
function shingles(text) {
  const words=text.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
  if(words.length<8 || words.length>2000) return null;
  return new Set(words.slice(0,-2).map((_,i)=>words.slice(i,i+3).join(' ')));
}
function similarity(a,b) {
  let common=0;for(const x of a)if(b.has(x))common++;
  return common/(a.size+b.size-common);
}

/** Local normalized export adapter. Caller supplies an independently authorized
 * scope allowlist; the manifest itself cannot grant authority. No provider
 * calls, filesystem access, persistence or publication side effects. */
export async function reconcileHistoryExport(bundle,{authorizedScopes}={}) {
  if(!Array.isArray(authorizedScopes)||!authorizedScopes.length||authorizedScopes.length>100) throw new Error('authorization scope allowlist required');
  const allowed=new Set(authorizedScopes.map(scopeKey));
  if(bundle?.contract!=='fcr/publishing-history-export@v1'||!Array.isArray(bundle.datasets)||bundle.datasets.length>100)throw new Error('invalid export');
  let total=0,chars=0;
  for(const d of bundle.datasets){
    if(!allowed.has(scopeKey(d.scope)))throw new Error('scope not authorized');
    if(typeof d.exhausted!=='boolean'||!Array.isArray(d.records))throw new Error('invalid dataset');
    total+=d.records.length;if(total>10000)throw new Error('record limit');
    for(const r of d.records){if(r?.scope!==undefined&&scopeKey(r.scope)!==scopeKey(d.scope))throw new Error('record scope mismatch');if(typeof r?.text!=='string'||r.text.length>100000)throw new Error('invalid text');chars+=r.text.length;if(chars>10000000)throw new Error('text limit');}
  }
  const scans=[], textByIdentity=new Map(), conflicts=new Set();
  for(const d of bundle.datasets){
    const count=Math.max(1,Math.ceil(d.records.length/1000));
    const scan=await collectPublishingHistory({scope:d.scope,from:d.from,to:d.to,maxPages:count,readPage:async({cursor})=>{
      const index=cursor===null?0:Number(cursor);
      return {scope:d.scope,from:d.from,to:d.to,records:d.records.slice(index*1000,(index+1)*1000).map(r=>({...r,scope:d.scope})),nextCursor:index+1<count||!d.exhausted?String(index+1):null};
    }});
    scans.push(scan);
    for(const ext of scan.conflicts) conflicts.add(recordKey(d.scope,ext));
    const accepted=new Map(scan.records.map(r=>[r.externalId,r]));
    for(const r of d.records){
      const observed=accepted.get(r.externalId);if(!observed)continue;
      const text=normalized(r.text);
      if((text?hash(text):null)!==observed.textHash)continue;
      const k=recordKey(d.scope,r.externalId),prior=textByIdentity.get(k);
      if(prior&&(prior.hash!==observed.textHash||prior.publishedAt!==observed.publishedAt))conflicts.add(k);
      if(!prior)textByIdentity.set(k,{scope:observed.scope,externalId:observed.externalId,evidenceRef:observed.evidenceRef,hash:observed.textHash,publishedAt:observed.publishedAt,text});
    }
  }
  const reconciliation=reconcilePublishingHistory(scans);
  const rows=[...textByIdentity.entries()].filter(([k])=>!conflicts.has(k)).map(([,r])=>r);
  const candidates=[];
  let state='EVALUATED';
  if(rows.length>500) state='BLOCKED_RECORD_LIMIT';
  else {
    const vectors=rows.map(r=>shingles(r.text));
    outer: for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
      const a=rows[i],b=rows[j];if(a.scope.owner!==b.scope.owner||a.hash===b.hash||!vectors[i]||!vectors[j])continue;
      const score=similarity(vectors[i],vectors[j]);if(score<0.75)continue;
      const ref=r=>({scope:r.scope,externalId:r.externalId,evidenceRef:r.evidenceRef});
      candidates.push({classification:'LEXICAL_NEAR_MATCH_CANDIDATE',score,records:[ref(a),ref(b)],originalAuthor:'UNKNOWN'});
      if(candidates.length===1000){state='PARTIAL_CANDIDATE_LIMIT';break outer;}
    }
  }
  return {contract:'fcr/publishing-history-export-report@v1',reconciliation,observations:scans,nearMatch:{state,method:'word-trigram-jaccard',threshold:0.75,candidates,accuracy:'UNKNOWN'},authorizesPublication:false,authorizesDeletion:false};
}
