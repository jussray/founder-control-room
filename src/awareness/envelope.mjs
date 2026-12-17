import { createHash, createPublicKey, createPrivateKey, sign, verify } from 'node:crypto';

export const ZERO_HASH = '0'.repeat(64);
const INTENT = 'fcr/awareness-intent@1';
const EVENT = 'fcr/awareness-event@1';
const fields = ['contract','agent','keyId','project','repository','environment','deliveryId','eventType','payloadHash','sourceObservedAt','issuedAt'];
const eventFields = ['contract','sequence','previousHash','receivedAt','ledgerKeyId','intent','agentSignature','hash','ledgerSignature'];
const ID = /^[a-z0-9][a-z0-9_.:-]{0,127}$/;
const REPO = /^[a-z0-9_.-]{1,100}\/[a-z0-9_.-]{1,100}$/;
const HASH = /^[a-f0-9]{64}$/;
const accepted = new WeakSet();
const fail = message => { throw new Error(message); };
function exact(value, keys) {
  if (!value || Object.getPrototypeOf(value)!==Object.prototype || Object.keys(value).length!==keys.length || keys.some(k=>!Object.hasOwn(value,k))) fail('invalid fields');
}
function iso(value) {
  if(typeof value!=='string') fail('invalid timestamp');
  const t=Date.parse(value);
  if(!Number.isFinite(t)||new Date(t).toISOString()!==value) fail('noncanonical timestamp');
  return t;
}
function token(value, pattern=ID) {
  if(typeof value!=='string'||!pattern.test(value)) fail('invalid token');
  return value;
}
function sequence(value, allowZero=false) {
  if(typeof value!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(value)) fail('invalid sequence');
  const n=BigInt(value);
  if(n>9223372036854775807n||(!allowZero&&n===0n)) fail('sequence out of range');
  return n;
}
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function bytes(domain, list) { return Buffer.from(JSON.stringify([domain,...list]),'utf8'); }
function signature(value) {
  if(typeof value!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(value)) fail('invalid signature');
  const b=Buffer.from(value,'base64url');
  if(b.length!==64||b.toString('base64url')!==value) fail('noncanonical signature');
  return b;
}
function publicEd25519(value) {
  const k=value?.type==='public'?value:createPublicKey(value);
  if(k.asymmetricKeyType!=='ed25519') fail('wrong public key type');
  return k;
}
function privateEd25519(value) {
  const k=value?.type==='private'?value:createPrivateKey(value);
  if(k.asymmetricKeyType!=='ed25519') fail('wrong private key type');
  return k;
}
export function canonicalIntent(value) {
  exact(value,fields);
  if(value.contract!==INTENT) fail('wrong intent contract');
  for(const k of ['agent','keyId','project','environment','deliveryId','eventType']) token(value[k]);
  token(value.repository,REPO); token(value.payloadHash,HASH);
  if(iso(value.sourceObservedAt)>iso(value.issuedAt)) fail('observation after issue');
  return bytes(INTENT,fields.slice(1).map(k=>value[k]));
}
export function verifyIntent(signed, registered, receivedAt) {
  exact(signed,['intent','signature']);
  const raw=canonicalIntent(signed.intent);
  const now=iso(receivedAt), i=signed.intent;
  if(!registered||registered.state!=='active'||['agent','keyId','project','repository','environment'].some(k=>registered[k]!==i[k])) fail('key not active in exact scope');
  if(iso(registered.validFrom)>now||(registered.validUntil!==null&&iso(registered.validUntil)<=now)) fail('key outside validity');
  const issue=iso(i.issuedAt);
  if(issue>now||now-issue>300000||issue<iso(registered.validFrom)) fail('intent outside acceptance window');
  if(!verify(null,raw,publicEd25519(registered.publicKey),signature(signed.signature))) fail('invalid agent signature');
  const result=Object.freeze({intent:Object.freeze({...i}),signature:signed.signature,receivedAt});
  accepted.add(result);
  return result;
}
function receiptBytes(entry) {
  if(entry.contract!==EVENT) fail('wrong event contract');
  sequence(entry.sequence);token(entry.previousHash,HASH);iso(entry.receivedAt);token(entry.ledgerKeyId);
  if(iso(entry.intent.issuedAt)>iso(entry.receivedAt)) fail('receipt predates intent');
  signature(entry.agentSignature);
  return bytes(EVENT,[entry.sequence,entry.previousHash,entry.receivedAt,entry.ledgerKeyId,canonicalIntent(entry.intent).toString('utf8'),entry.agentSignature]);
}
export function createReceipt({verified,sequence:seq,previousHash,receivedAt,ledgerKeyId,ledgerPrivateKey}) {
  if(!accepted.has(verified)||verified.receivedAt!==receivedAt) fail('unverified intent or time');
  const entry={contract:EVENT,sequence:seq,previousHash,receivedAt,ledgerKeyId,intent:verified.intent,agentSignature:verified.signature};
  const raw=receiptBytes(entry);
  return Object.freeze({...entry,hash:digest(raw),ledgerSignature:sign(null,raw,privateEd25519(ledgerPrivateKey)).toString('base64url')});
}
// Anchor and ledger key must come from trusted independent configuration, never the caller's window.
export function verifyWindow(entries,anchor,scope,{ledgerKeyId,ledgerPublicKey}) {
  if(!Array.isArray(entries)||entries.length>1000) fail('invalid window');
  let n=sequence(anchor.sequence,true), hash=token(anchor.hash,HASH);
  if((n===0n)!==(hash===ZERO_HASH)) fail('invalid genesis anchor');
  const key=publicEd25519(ledgerPublicKey);
  for(const e of entries){
    exact(e,eventFields); const raw=receiptBytes(e);
    if(sequence(e.sequence)!==n+1n||e.previousHash!==hash||e.ledgerKeyId!==ledgerKeyId||['project','repository','environment'].some(k=>e.intent[k]!==scope[k])) fail('chain or scope mismatch');
    if(digest(raw)!==e.hash||!verify(null,raw,key,signature(e.ledgerSignature))) fail('invalid ledger evidence');
    n++;hash=e.hash;
  }
  return Object.freeze({sequence:n.toString(),hash});
}
