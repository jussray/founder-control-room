import { reconcileHistoryExport } from './publishingHistoryExport.mjs';

const ID=/^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,239}$/;
const scopeFields=['owner','provider','platform','account'];
const validId=v=>typeof v==='string'&&ID.test(v);
function scopeKey(s){
 if(!s||!scopeFields.every(k=>validId(s[k])))throw Error('invalid scope');
 return JSON.stringify(scopeFields.map(k=>s[k]));
}
function recordKey(s,externalId){
 if(!validId(externalId))throw Error('invalid record identity');
 return JSON.stringify([scopeKey(s),externalId]);
}
const pairKey=(a,b)=>JSON.stringify([a,b].sort());
const ratio=(a,b)=>b===0?null:a/b;
const base={contract:'fcr/publishing-history-benchmark@v1',evaluationScope:'LABELED_PAIRS_ONLY',labelProvenance:'CALLER_SUPPLIED_NOT_INDEPENDENTLY_VERIFIED',providerCompleteness:'UNKNOWN',productionAccuracy:'UNKNOWN',authorizesPublication:false,authorizesDeletion:false,authorizesExternalSharing:false};

/** Evaluate only independently supplied pair labels; an unlabelled candidate
 * is neither a true nor a false positive. No identifiers, text, scores for
 * individual pairs or provider credentials leave this aggregate result. */
export async function benchmarkHistoryExport({bundle,labels,owner,authorizedScopes}){
 if(!validId(owner)||!Array.isArray(authorizedScopes)||!authorizedScopes.length||authorizedScopes.length>100||authorizedScopes.some(s=>s?.owner!==owner))throw Error('owner scope authorization required');
 const allowed=new Set(authorizedScopes.map(scopeKey));
 if(bundle?.contract!=='fcr/publishing-history-export@v1'||!Array.isArray(bundle.datasets)||!bundle.datasets.length||bundle.datasets.length>100)throw Error('invalid benchmark export');
 if(!Array.isArray(labels)||!labels.length||labels.length>2000)throw Error('invalid label collection');
 let size=0;
 for(const d of bundle.datasets){
  if(!allowed.has(scopeKey(d.scope)))throw Error('scope not authorized');
  if(!Array.isArray(d.records))throw Error('invalid dataset');
  size+=d.records.length;if(size>500)throw Error('benchmark record limit');
 }
 const labeled=new Map();
 for(const l of labels){
  if(l?.label!=='MATCH'&&l?.label!=='DISTINCT')throw Error('invalid label');
  if(!allowed.has(scopeKey(l.left?.scope))||!allowed.has(scopeKey(l.right?.scope)))throw Error('label scope not authorized');
  const a=recordKey(l.left.scope,l.left.externalId),b=recordKey(l.right.scope,l.right.externalId);
  if(a===b)throw Error('label requires distinct records');
  const k=pairKey(a,b);if(labeled.has(k))throw Error('duplicate label');
  labeled.set(k,{a,b,label:l.label});
 }
 const report=await reconcileHistoryExport(bundle,{authorizedScopes});
 const empty={...base,status:'BLOCKED_INCOMPLETE_INPUT',labelCount:labeled.size,counts:null,precision:null,recall:null,f1:null};
 // Conservative: no scores from a partial, conflicting, invalid, or
 // candidate-limited dataset. Exhausted export still isn't provider proof.
 if(report.reconciliation.coverage.length!==bundle.datasets.length||report.reconciliation.coverage.some(s=>s.state!=='EXHAUSTED')||report.reconciliation.conflictCount!==0||report.nearMatch.state!=='EVALUATED')return empty;
 const identities=new Set();
 for(const d of bundle.datasets)for(const r of d.records)identities.add(recordKey(d.scope,r.externalId));
 const groups=new Map();
 for(const [index,group] of report.reconciliation.candidateGroups.entries()){
  for(const r of group.records)groups.set(recordKey(r.scope,r.externalId),index);
 }
 const near=new Set(report.nearMatch.candidates.map(c=>pairKey(...c.records.map(r=>recordKey(r.scope,r.externalId)))));
 const counts={truePositive:0,falsePositive:0,falseNegative:0,trueNegative:0};
 for(const [k,{a,b,label}] of labeled){
  if(!identities.has(a)||!identities.has(b))throw Error('unknown labeled record');
  const prediction=(groups.has(a)&&groups.get(a)===groups.get(b))||near.has(k);
  const field=prediction?(label==='MATCH'?'truePositive':'falsePositive'):(label==='MATCH'?'falseNegative':'trueNegative');
  counts[field]++;
 }
 const {truePositive:tp,falsePositive:fp,falseNegative:fn}=counts;
 return {...base,status:'EVALUATED',labelCount:labeled.size,counts,precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn),f1:ratio(2*tp,2*tp+fp+fn)};
}
