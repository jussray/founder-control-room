// Source-only identity continuity. Not a session, permission, entitlement,
// alias enrollment, founder middleware, or execution authority.
export const RECOGNITION_CONTRACT = 'fcr/founder-recognition@v1' as const;
export type Product = 'fcr' | 'chief' | 'promptos' | 'sol' | 'jusspay';
type Scope = Readonly<{ issuer:string; clientId:string; subject:string; tenantId:string; product:Product }>;
export type VerifiedAlias = Scope & Readonly<{ state:'verified'; audience:string; purpose:'recognition'; issuedAt:number; expiresAt:number; revoked:false; assurance:'mfa' }>;
export type AliasRecord = Scope & Readonly<{ bindingId:string; version:number; canonicalIssuer:string; canonicalSubject:string; approvedReceiptId:string; validFrom:number; validUntil:number; revokedAt:number|null }>;
export type CanonicalFounder = Readonly<{ issuer:string; subject:string; tenantId:string; active:true }>;
export interface RecognitionDependencies {
  // Trusted server-side verifier independently checks token signature, issuer,
  // client and audience, enrollment, revocation and MFA. Never trust decoded claims.
  verify(evidence:unknown, expected:{product:Product; audience:string; purpose:'recognition'}):Promise<VerifiedAlias|null>;
  // Atomic unique registry for immutable issuer/client/subject/product/tenant.
  lookup(scope:Scope):Promise<readonly AliasRecord[]>;
  verifyBindingApproval(record:AliasRecord):Promise<boolean>;
  readCanonicalFounder(expected:{issuer:string; subject:string;tenantId:string}):Promise<CanonicalFounder|null>;
  now?:()=>number;
}
type Result = Readonly<{recognized:false; reason:'denied'|'unavailable'; authorizationGranted:false; entitlementGranted:false}>
 | Readonly<{recognized:true; contract:typeof RECOGNITION_CONTRACT; canonical:CanonicalFounder; bindingId:string; expiresAt:number; authorizationGranted:false; entitlementGranted:false}>;
const deny=(reason:'denied'|'unavailable'):Result=>({recognized:false,reason,authorizationGranted:false,entitlementGranted:false});
const products=new Set<Product>(['fcr','chief','promptos','sol','jusspay']);
const id=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,199}$/.test(v);
const issuer=(v:unknown):v is string=>{if(typeof v!=='string'||v.length>256)return false;try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&v===u.href.replace(/\/$/,'')&&u.pathname.split('/').every(x=>x!=='.'&&x!=='..');}catch{return false;}};
const time=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const fresh=(a:VerifiedAlias,now:number)=>time(a.issuedAt)&&time(a.expiresAt)&&time(now)&&a.issuedAt<=now&&a.expiresAt>now&&a.expiresAt-a.issuedAt<=300000;
const sameScope=(a:Scope,b:Scope)=>a.issuer===b.issuer&&a.clientId===b.clientId&&a.subject===b.subject&&a.tenantId===b.tenantId&&a.product===b.product;
const sameRecord=(a:AliasRecord,b:AliasRecord)=>sameScope(a,b)&&a.bindingId===b.bindingId&&a.version===b.version&&a.canonicalIssuer===b.canonicalIssuer&&a.canonicalSubject===b.canonicalSubject&&a.approvedReceiptId===b.approvedReceiptId&&a.validFrom===b.validFrom&&a.validUntil===b.validUntil&&a.revokedAt===b.revokedAt;
const validRecord=(r:AliasRecord,s:Scope,now:number)=>sameScope(r,s)&&id(r.bindingId)&&time(r.version)&&r.version>0&&issuer(r.canonicalIssuer)&&id(r.canonicalSubject)&&id(r.approvedReceiptId)&&time(r.validFrom)&&time(r.validUntil)&&r.validFrom<=now&&r.validUntil>now&&r.revokedAt===null;
export async function recognizeFounderIdentity(input:Readonly<{product:Product; audience:string; evidence:unknown}>,dependencies:RecognitionDependencies):Promise<Result>{
 try{
  // Product/audience are chosen by the trusted caller's configured route, not UI.
  if(!products.has(input.product)||!id(input.audience)||input.evidence==null)return deny('denied');
  const now=dependencies.now??Date.now;
  const alias=await dependencies.verify(input.evidence,{product:input.product,audience:input.audience,purpose:'recognition'});
  if(!alias||alias.state!=='verified'||alias.purpose!=='recognition'||alias.audience!==input.audience||alias.product!==input.product||
    alias.revoked!==false||alias.assurance!=='mfa'||!issuer(alias.issuer)||!id(alias.clientId)||!id(alias.subject)||!id(alias.tenantId)||!fresh(alias,now()))return deny('denied');
  const a=Object.freeze({...alias});
  const scope:Scope=Object.freeze({issuer:a.issuer,clientId:a.clientId,subject:a.subject,tenantId:a.tenantId,product:a.product});
  const rows=await dependencies.lookup(scope);const found=rows?.[0];
  if(!Array.isArray(rows)||rows.length!==1||!found||!validRecord(found,scope,now()))return deny('denied');
  const record=Object.freeze({...found});
  if(await dependencies.verifyBindingApproval(record)!==true)return deny('denied');
  const expected={issuer:record.canonicalIssuer,subject:record.canonicalSubject,tenantId:record.tenantId};
  const canonical=await dependencies.readCanonicalFounder(expected);
  if(!canonical||canonical.active!==true||canonical.issuer!==expected.issuer||canonical.subject!==expected.subject||canonical.tenantId!==expected.tenantId)return deny('denied');
  // Re-read current registry to reject an ambiguous, edited or revoked link.
  const last=await dependencies.lookup(scope);const current=last?.[0];const checked=now();
  if(!Array.isArray(last)||last.length!==1||!current||!sameRecord(record,current)||!validRecord(current,scope,checked)||!fresh(a,checked))return deny('denied');
  return Object.freeze({recognized:true,contract:RECOGNITION_CONTRACT,canonical:Object.freeze({...expected,active:true as const}),bindingId:record.bindingId,
    expiresAt:Math.min(a.expiresAt,record.validUntil),authorizationGranted:false,entitlementGranted:false});
 }catch{return deny('unavailable');}
}
