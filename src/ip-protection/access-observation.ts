// Source-only projection, unmounted. This never grants access or verifies identity/provider signatures.
export type AccessObservationRow = Readonly<{
  id:string; tenantId:string; projectId:string; grantId:string; authority:'fcr-mediated';
  grantVersion:number; sourceReleaseSha:string; decision:'access_verified'|'access_denied'|'outcome_unverified';
  receiptDigest:string; providerWitnessDigest:string|null; observedAt:string;
}>;
export type ObservationScope = Readonly<{tenantId:string;projectId:string;sourceReleaseSha:string;windowStart:string;windowEnd:string}>;
type SuppliedRead = Readonly<{rows:readonly AccessObservationRow[];exactCount:number|null}>;
const id=(x:unknown):x is string=>typeof x==='string'&&x===x.trim()&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(x);
const hex=(x:unknown,n:number):boolean=>typeof x==='string'&&x.length===n&&!/[^a-f0-9]/.test(x);
const time=(x:unknown):number=>{if(typeof x!=='string')return NaN;const t=Date.parse(x);return Number.isFinite(t)&&new Date(t).toISOString()===x?t:NaN;};
const MAX=5000;
const unverified=(reason:string)=>Object.freeze({state:'unverified' as const,reason,reportedVerifiedAccessRows:null,deniedRows:null,unverifiedRows:null,sampleComplete:false,globalCoverage:'unknown' as const,providerAuthority:false as const,executionEnabled:false as const});
/** Rows are supplied from a future server-owned read adapter, never HTTP input.
 * A structurally valid reported receipt is NOT independent proof of use.
 * No recipient identity or row detail is projected. A missing/incomplete read is not zero.
 */
export function summarizeAccessObservationRows(scope:ObservationScope,read:SuppliedRead|undefined){
  if(!scope||!id(scope.tenantId)||!id(scope.projectId)||!hex(scope.sourceReleaseSha,40))return unverified('invalid_scope');
  const start=time(scope.windowStart),end=time(scope.windowEnd);
  if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)return unverified('invalid_scope');
  if(!read||!Array.isArray(read.rows)||!Number.isSafeInteger(read.exactCount)||read.exactCount!==read.rows.length||read.rows.length>MAX)return unverified('missing_or_incomplete_read');
  const ids=new Set<string>(),receipts=new Set<string>();let reported=0,denied=0,unknown=0;
  for(const row of read.rows){
    if(!row||row.tenantId!==scope.tenantId||row.projectId!==scope.projectId||row.sourceReleaseSha!==scope.sourceReleaseSha||row.authority!=='fcr-mediated'||!id(row.id)||!id(row.grantId)||!Number.isSafeInteger(row.grantVersion)||row.grantVersion<1||!hex(row.receiptDigest,64)||ids.has(row.id)||receipts.has(row.receiptDigest))return unverified('invalid_or_duplicate_receipt');
    const observed=time(row.observedAt);if(!Number.isFinite(observed)||observed<start||observed>=end)return unverified('invalid_receipt_time');
    ids.add(row.id);receipts.add(row.receiptDigest);
    if(row.decision==='access_verified'&&hex(row.providerWitnessDigest,64)){reported++;}
    else if(row.decision==='access_denied'&&row.providerWitnessDigest===null){denied++;}
    else if(row.decision==='outcome_unverified'&&row.providerWitnessDigest===null){unknown++;}
    else return unverified('invalid_receipt_outcome');
  }
  return Object.freeze({state:'reported_rows_only' as const,reportedVerifiedAccessRows:reported,deniedRows:denied,unverifiedRows:unknown,sampleComplete:true,globalCoverage:'unknown' as const,providerAuthority:false as const,executionEnabled:false as const});
}
