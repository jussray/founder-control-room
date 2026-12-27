import {createHash} from 'node:crypto';

const MAX_FILES=512,MAX_FILE_BYTES=8*1024*1024,MAX_TOTAL_BYTES=64*1024*1024,MAX_MATCHES=32;
const SHA256=/^[a-f0-9]{64}$/,GIT_SHA=/^[a-f0-9]{40}$/;
export type FileFingerprint=Readonly<{sha256:string;gitBlob:string}>;
export type PrivateFile=Readonly<{path:string;bytes?:Uint8Array;fingerprint?:FileFingerprint}>;
export type PrivateSourceFile=PrivateFile & Readonly<{repository:string;commit:string;exactCommitVerified:boolean}>;
type PreparedFile=Readonly<{path:string;fingerprint:FileFingerprint;bytesObserved:boolean}>;
type PreparedPrivate=PreparedFile & Readonly<{raw?:Uint8Array}>;
type PreparedSource=PreparedFile & Readonly<{repository:string;commit:string;exactCommitVerified:boolean}>;
export type MatchStatus='exact_bytes_observed'|'matching_supplied_digests'|'modified_path_candidate'|'missing_in_supplied_manifest'|'unverified_source'|'ambiguous_candidates';
export type PrivateFileMatch=Readonly<{exportPath:string;exportFingerprint:FileFingerprint;status:MatchStatus;candidateCount:number;candidates:readonly PreparedSource[]}>;
export type SourceCoverage=Readonly<{repository:string;commit:string;sourcePath:string;status:'matching_export_digest'|'same_path_modified_candidate'|'missing_in_supplied_export'|'unverified_source'}>;
export type PrivateMatchingResult=Readonly<{matches:readonly PrivateFileMatch[];sourceCoverage:readonly SourceCoverage[];inventoryComplete:boolean;usageVerified:false;ownershipVerified:false;licenseVerified:false;authorizesExecution:false;visibility:'owner-private'}>;

/** No filesystem access. Reject aliases that could confuse export/import path identity. */
function checkedPath(p:unknown):string {
  if(typeof p!=='string'||p.length<1||p.length>512||p!==p.normalize('NFC')||/[\p{Cc}\p{Cf}\\:%]/u.test(p)||p.startsWith('/')||p.endsWith('/'))throw Error('invalid_private_path');
  const seg=p.split('/');
  if(seg.length>32||seg.some(x=>!x||x==='.'||x==='..'||x.trim()!==x||x.endsWith('.')||x.length>255||/^[. ]*$/.test(x)))throw Error('invalid_private_path');
  return p;
}
function fingerprint(bytes:Uint8Array):FileFingerprint{
  // Git SHA-1 is the blob object ID, not SHA-1(raw bytes). SHA-256 remains primary.
  return Object.freeze({sha256:createHash('sha256').update(bytes).digest('hex'),gitBlob:createHash('sha1').update(`blob ${bytes.byteLength}\0`,'utf8').update(bytes).digest('hex')});
}
function checkedFingerprint(f:FileFingerprint|undefined):FileFingerprint{
  if(!f||typeof f.sha256!=='string'||typeof f.gitBlob!=='string'||!SHA256.test(f.sha256)||!GIT_SHA.test(f.gitBlob))throw Error('invalid_fingerprint');
  return Object.freeze({sha256:f.sha256,gitBlob:f.gitBlob});
}
function equal(a:FileFingerprint,b:FileFingerprint){return a.sha256===b.sha256&&a.gitBlob===b.gitBlob;}
function prepare(f:PrivateFile,budget:{bytes:number}):PreparedPrivate{
  if(!f)throw Error('invalid_file');
  const path=checkedPath(f.path);
  if(f.bytes!==undefined){
    if(!(f.bytes instanceof Uint8Array)||f.bytes.byteLength>MAX_FILE_BYTES||budget.bytes+f.bytes.byteLength>MAX_TOTAL_BYTES)throw Error('private_byte_bound');
    budget.bytes+=f.bytes.byteLength;
    const raw=Uint8Array.from(f.bytes);const fp=fingerprint(raw);
    if(f.fingerprint!==undefined&&!equal(fp,checkedFingerprint(f.fingerprint)))throw Error('fingerprint_mismatch');
    return Object.freeze({path,fingerprint:fp,bytesObserved:true,raw});
  }
  return Object.freeze({path,fingerprint:checkedFingerprint(f.fingerprint),bytesObserved:false});
}
function sourceRef(s:PrivateSourceFile){
  if(typeof s.repository!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(s.repository)||typeof s.commit!=='string'||!GIT_SHA.test(s.commit)||typeof s.exactCommitVerified!=='boolean')throw Error('invalid_source_ref');
}
/** Local owner-private computation only. exactCommitVerified and inventoryComplete are
 * attestations from the trusted owner-side acquisition adapter, not independently verified here.
 * Do not mount this as a public endpoint, publish hashes, or infer usage, authorship or license.
 * No normalization of contents, no fuzzy inference, no external acquisition or filesystem reads.
 */
function denseEntries<T>(input:readonly T[]):T[]{
  const output:T[]=[];
  for(let index=0;index<input.length;index++){
    const property=Object.getOwnPropertyDescriptor(input,index);
    if(!property||!Object.hasOwn(property,'value')||property.value===undefined)throw Error('sparse_or_inherited_private_inventory');
    output.push(property.value as T);
  }
  return output;
}
export function matchPrivateExport(exportFiles:readonly PrivateFile[],sourceFiles:readonly PrivateSourceFile[],inventoryComplete:boolean):PrivateMatchingResult{
  if(!Array.isArray(exportFiles)||!Array.isArray(sourceFiles)||exportFiles.length>MAX_FILES||sourceFiles.length>MAX_FILES||typeof inventoryComplete!=='boolean')throw Error('private_inventory_bound');
  const budget={bytes:0},seenExport=new Set<string>(),seenSource=new Set<string>();
  const exportEntries=denseEntries(exportFiles),sourceEntries=denseEntries(sourceFiles);
  const exports=exportEntries.map(f=>{const p=prepare(f,budget),key=p.path.toLowerCase();if(seenExport.has(key))throw Error('duplicate_export_path');seenExport.add(key);return p;});
  const sources=sourceEntries.map(s=>{const p=prepare(s,budget);sourceRef(s);const key=JSON.stringify([s.repository.toLowerCase(),s.commit,p.path.toLowerCase()]);if(seenSource.has(key))throw Error('duplicate_source_path');seenSource.add(key);return Object.freeze({...p,repository:s.repository,commit:s.commit,exactCommitVerified:s.exactCommitVerified});});
  // A contradictory pair across inventories is not a similarity result.
  const matches=exports.map((e):PrivateFileMatch=>{
    const suspicious=sources.filter(s=>((s.fingerprint.sha256===e.fingerprint.sha256)!==(s.fingerprint.gitBlob===e.fingerprint.gitBlob)) || (equal(s.fingerprint,e.fingerprint)&&s.raw!==undefined&&e.raw!==undefined&&!Buffer.from(s.raw).equals(e.raw)));
    const exact=sources.filter(s=>equal(s.fingerprint,e.fingerprint));
    const samePath=sources.filter(s=>s.path===e.path);
    const verifiedExact=exact.filter(s=>s.exactCommitVerified);
    let status:MatchStatus,candidates:PreparedSource[];
    if(suspicious.length){status='unverified_source';candidates=suspicious;}
    else if(verifiedExact.length){status=e.raw!==undefined&&verifiedExact.every(s=>s.raw!==undefined&&Buffer.from(s.raw).equals(e.raw!))?'exact_bytes_observed':'matching_supplied_digests';candidates=verifiedExact;}
    else if(exact.length){status='unverified_source';candidates=exact;}
    else if(samePath.length){status=samePath.every(s=>s.exactCommitVerified)?'modified_path_candidate':'unverified_source';candidates=samePath;}
    else {status=inventoryComplete?'missing_in_supplied_manifest':'unverified_source';candidates=[];}
    // Never silently return a partial set as complete.
    if(candidates.length>MAX_MATCHES)return Object.freeze({exportPath:e.path,exportFingerprint:e.fingerprint,status:'ambiguous_candidates',candidateCount:candidates.length,candidates:Object.freeze([])});
    return Object.freeze({exportPath:e.path,exportFingerprint:e.fingerprint,status,candidateCount:candidates.length,candidates:Object.freeze(candidates.map(s=>Object.freeze({path:s.path,fingerprint:s.fingerprint,bytesObserved:s.bytesObserved,repository:s.repository,commit:s.commit,exactCommitVerified:s.exactCommitVerified})))});
  });
  const sourceCoverage=sources.map((s):SourceCoverage=>{const exact=exports.some(e=>equal(e.fingerprint,s.fingerprint));const conflicting=exports.some(e=>(s.fingerprint.sha256===e.fingerprint.sha256)!==(s.fingerprint.gitBlob===e.fingerprint.gitBlob));return Object.freeze({repository:s.repository,commit:s.commit,sourcePath:s.path,status:!s.exactCommitVerified||conflicting?'unverified_source':exact?'matching_export_digest':exports.some(e=>e.path===s.path)?'same_path_modified_candidate':'missing_in_supplied_export'});});
  return Object.freeze({matches:Object.freeze(matches),sourceCoverage:Object.freeze(sourceCoverage),inventoryComplete,usageVerified:false,ownershipVerified:false,licenseVerified:false,authorizesExecution:false,visibility:'owner-private'});
}
