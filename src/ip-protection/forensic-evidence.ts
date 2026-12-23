// Only server-approved non-secret public evidence enters this projection.
// Byte hashes and chain continuity do not prove authorship, infringement or authority.
export type EvidenceRelation = 'possible_match'|'fork'|'dependency'|'copy_candidate'|'remix_candidate'|'impersonation_candidate'|'reference';
export type EvidenceInput = {
  tenantId:string; projectId:string; assetId:string; approvedPublicArtifact:Uint8Array;
  approval:{public:true;nonSecret:true;approved:true};
  source:{url:string;commit?:string;exactCommitVerified?:true}; relation:EvidenceRelation;
};
export type EvidenceReceipt=Readonly<{
  schema:'fcr.ip-evidence.v1'; sequence:number; previousDigest:string|null; tenantId:string; projectId:string; assetId:string;
  sourceUrl:string; commit:string|null; artifactDigest:string; relation:EvidenceRelation;
  assessment:'unreviewed'; recordedAt:string; digest:string;
}>;
const relations=new Set<EvidenceRelation>(['possible_match','fork','dependency','copy_candidate','remix_candidate','impersonation_candidate','reference']);
const hex=/^[a-f0-9]{64}$/;const sha=/^[a-f0-9]{40}$/;const assetId=/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
async function hash(bytes:Uint8Array):Promise<string>{
  const copy=Uint8Array.from(bytes);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',copy)),b=>b.toString(16).padStart(2,'0')).join('');
}
// Syntactic validation only. No DNS resolution or network fetch takes place here.
export function publicEvidenceUrl(raw:string):string{
  if(typeof raw!=='string'||!/^https:\/\//.test(raw)||/[\s\\]/.test(raw))throw Error('invalid_public_url');
  const u=new URL(raw);const host=u.hostname;
  if(u.protocol!=='https:'||u.username||u.password||u.port||raw.includes('?')||raw.includes('#')||!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host)||!/[a-z]$/.test(host)||/\.(?:localhost|local|internal|lan|home|test|invalid|example|onion)$/.test(host)||host==='localhost'||['example.com','example.net','example.org'].includes(host))throw Error('invalid_public_url');
  return u.href;
}
function sourceRef(source:EvidenceInput['source']):{sourceUrl:string;commit:string|null}{
  if(!source)throw Error('invalid_source');const sourceUrl=publicEvidenceUrl(source.url);
  if(source.commit===undefined&&source.exactCommitVerified===undefined)return{sourceUrl,commit:null};
  const commit=source.commit;const u=new URL(sourceUrl);
  // exactCommitVerified is from a trusted adapter, never from a request body.
  if(source.exactCommitVerified!==true||typeof commit!=='string'||!sha.test(commit)||u.hostname!=='github.com'||!(new RegExp('^/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/(?:blob/'+commit+'/[^/].*|commit/'+commit+')$')).test(u.pathname)||/%/.test(u.pathname))throw Error('unverified_immutable_source');
  return{sourceUrl,commit};
}
function payload(r:Omit<EvidenceReceipt,'digest'>){return JSON.stringify([r.schema,r.sequence,r.previousDigest,r.tenantId,r.projectId,r.assetId,r.sourceUrl,r.commit,r.artifactDigest,r.relation,r.assessment,r.recordedAt]);}
async function receiptDigest(r:Omit<EvidenceReceipt,'digest'>){return hash(new TextEncoder().encode(payload(r)));}
export async function verifyEvidenceReceipt(r:EvidenceReceipt):Promise<boolean>{try{
  if(!r||r.schema!=='fcr.ip-evidence.v1'||!Number.isSafeInteger(r.sequence)||r.sequence<1||(r.sequence===1?r.previousDigest!==null:typeof r.previousDigest!=='string'||!hex.test(r.previousDigest))||typeof r.tenantId!=='string'||!assetId.test(r.tenantId)||typeof r.projectId!=='string'||!assetId.test(r.projectId)||typeof r.assetId!=='string'||!assetId.test(r.assetId)||typeof r.artifactDigest!=='string'||!hex.test(r.artifactDigest)||!relations.has(r.relation)||r.assessment!=='unreviewed'||typeof r.recordedAt!=='string'||new Date(r.recordedAt).toISOString()!==r.recordedAt||typeof r.digest!=='string'||!hex.test(r.digest))return false;
  const source=sourceRef(r.commit===null?{url:r.sourceUrl}:{url:r.sourceUrl,commit:r.commit,exactCommitVerified:true});return source.sourceUrl===r.sourceUrl&&(await receiptDigest(r))===r.digest;
}catch{return false;}}
// Caller must append atomically against unique sequence and prior digest. Hash-chain proof is not a signature.
export async function appendEvidence(input:EvidenceInput,previous:EvidenceReceipt|null,recordedAt:string):Promise<EvidenceReceipt>{
  if(!input||typeof input.tenantId!=='string'||!assetId.test(input.tenantId)||typeof input.projectId!=='string'||!assetId.test(input.projectId)||typeof input.assetId!=='string'||!assetId.test(input.assetId)||!relations.has(input.relation)||input.approval?.public!==true||input.approval?.nonSecret!==true||input.approval?.approved!==true||!(input.approvedPublicArtifact instanceof Uint8Array)||input.approvedPublicArtifact.length===0||input.approvedPublicArtifact.length>8*1024*1024||new Date(recordedAt).toISOString()!==recordedAt)throw Error('invalid_or_unapproved_evidence');
  const source=sourceRef(input.source);const artifact=Uint8Array.from(input.approvedPublicArtifact);const{tenantId,projectId,assetId:id,relation}=input;const prior=previous===null?null:{...previous};
  if(prior!==null&&(!(await verifyEvidenceReceipt(prior))||prior.tenantId!==tenantId||prior.projectId!==projectId||prior.assetId!==id||prior.sequence>=Number.MAX_SAFE_INTEGER||prior.recordedAt>recordedAt))throw Error('invalid_previous_receipt');
  const record={schema:'fcr.ip-evidence.v1' as const,sequence:(prior?.sequence??0)+1,previousDigest:prior?.digest??null,tenantId,projectId,assetId:id,...source,artifactDigest:await hash(artifact),relation,assessment:'unreviewed' as const,recordedAt};return Object.freeze({...record,digest:await receiptDigest(record)});
}
export async function verifyEvidenceChain(receipts:readonly EvidenceReceipt[]):Promise<boolean>{
  if(!Array.isArray(receipts)||receipts.length===0)return false;let previous:EvidenceReceipt|null=null;
  for(const current of receipts){const r={...current};if(!(await verifyEvidenceReceipt(r))||r.sequence!==(previous?.sequence??0)+1||r.previousDigest!==(previous?.digest??null)||(previous!==null&&(previous.tenantId!==r.tenantId||previous.projectId!==r.projectId||previous.assetId!==r.assetId||previous.recordedAt>r.recordedAt)))return false;previous=r;}
  return true;
}
