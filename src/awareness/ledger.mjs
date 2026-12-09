import { createHash, createPublicKey } from 'node:crypto';
import { canonicalIntent, verifyIntent, createReceipt, verifyWindow, ZERO_HASH } from './envelope.mjs';

const HASH=/^[a-f0-9]{64}$/;
const ID=/^[a-z0-9][a-z0-9_.:-]{0,127}$/;
const REPO=/^[a-z0-9_.-]{1,100}\/[a-z0-9_.-]{1,100}$/;
const MAX=9223372036854775807n;
function sequence(value){
  if(typeof value!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(value)||BigInt(value)>MAX)throw Error('invalid sequence');
  return BigInt(value);
}
function exactSnapshot(value,fields,message){
  if(!value||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==fields.length)throw Error(message);
  const result={};
  for(const field of fields){
    const d=Object.getOwnPropertyDescriptor(value,field);
    if(!d||!d.enumerable||!Object.hasOwn(d,'value'))throw Error(message);
    result[field]=d.value;
  }
  return Object.freeze(result);
}
function scopeArgs(scope){
  if(!scope||typeof scope.project!=='string'||typeof scope.repository!=='string'||typeof scope.environment!=='string'||!ID.test(scope.project)||!REPO.test(scope.repository)||!ID.test(scope.environment))throw Error('invalid scope');
  return {p_project:scope.project,p_repository:scope.repository,p_environment:scope.environment};
}
function validateHead(head){
  const n=sequence(head?.sequence);
  if(typeof head.hash!=='string'||!HASH.test(head.hash)||(n===0n)!==(head.hash===ZERO_HASH))throw Error('invalid head');
  return n;
}
function stable(value){
  if(Array.isArray(value))return value.map(stable);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])]));
  return value;
}
const wire=value=>Buffer.from(JSON.stringify(stable(value)),'utf8');

// Trusted server-only port. Authenticate and authorize callers before passing scopes here.
// The database RPC must atomically lock the registry key and chain head before appending.
// No public endpoint, key registration, or provider authorization is granted by this module.
export function createAwarenessLedger({rpc,ledgerKeyId,ledgerPrivateKey,ledgerPublicKey,clock=()=>new Date().toISOString()}){
  if(typeof rpc!=='function'||typeof clock!=='function')throw Error('trusted RPC and clock required');
  const keys={ledgerKeyId,ledgerPublicKey};
  async function read(name,args){
    const result=await rpc(name,args);
    if(!result||result.error||result.data==null)throw Error('awareness read unavailable: '+name);
    return result.data;
  }
  async function append(signed){
    const input=exactSnapshot(signed,['intent','signature'],'invalid signed packet');
    const i=exactSnapshot(input.intent,['contract','agent','keyId','project','repository','environment','deliveryId','eventType','payloadHash','sourceObservedAt','issuedAt'],'invalid signed intent');
    const canonical=canonicalIntent(i);
    const packet={intent:i,signature:input.signature};
    const args=scopeArgs(i);
    for(let attempt=0;attempt<3;attempt++){
      const key=await read('fcr_awareness_key_v1',{...args,p_key_id:i.keyId});
      if(!Array.isArray(key.eventTypes)||!key.eventTypes.includes(i.eventType))throw Error('event type not authorized');
      const pub=createPublicKey(key.publicKey);
      const keyFingerprint=createHash('sha256').update(pub.export({type:'spki',format:'der'})).digest('hex');
      if(key.keyFingerprint!==keyFingerprint)throw Error('key fingerprint mismatch');
      const head=await read('fcr_awareness_head_v1',args), n=validateHead(head);
      const receivedAt=clock(), verified=verifyIntent(packet,{...key,publicKey:pub},receivedAt);
      if(n===MAX)throw Error('sequence exhausted');
      const candidate=createReceipt({verified,sequence:(n+1n).toString(),previousHash:head.hash,receivedAt,ledgerKeyId,ledgerPrivateKey});
      let result;
      try{result=await rpc('fcr_awareness_append_v1',{p_entry:candidate,p_key_fingerprint:keyFingerprint});}
      catch{throw Error('append outcome unknown; reconcile exact delivery before retry');}
      if(!result||result.error||!result.data)throw Error('append outcome unknown; reconcile exact delivery before retry');
      const {status,entry}=result.data;
      if(status==='stale')continue;
      if(!['stored','duplicate'].includes(status)||!entry)throw Error('append response invalid; reconcile delivery');
      if(!canonical.equals(canonicalIntent(entry.intent))||entry.agentSignature!==packet.signature)throw Error('different intent for existing delivery');
      const previous=(sequence(entry.sequence)-1n).toString();
      verifyWindow([entry],{sequence:previous,hash:entry.previousHash},i,keys);
      if(status==='stored'&&!wire(candidate).equals(wire(entry)))throw Error('stored receipt mismatch; reconcile delivery');
      return Object.freeze({status,entry});
    }
    throw Error('chain contention; retry only after fresh readback');
  }
  async function delta(request){
    const input=exactSnapshot(request,['scope','anchor','through'],'invalid delta request');
    const scope=exactSnapshot(input.scope,['project','repository','environment'],'invalid scope');
    const anchor=exactSnapshot(input.anchor,['sequence','hash'],'invalid anchor');
    const through=input.through;
    const args=scopeArgs(scope), start=validateHead(anchor), finish=sequence(through);
    if(finish<start||finish-start>1000n)throw Error('window out of bounds');
    const entries=await read('fcr_awareness_delta_v1',{...args,p_since:anchor.sequence,p_through:through});
    if(!Array.isArray(entries)||BigInt(entries.length)!==finish-start)throw Error('incomplete awareness window');
    const end=verifyWindow(entries,anchor,scope,keys);
    if(end.sequence!==through)throw Error('window end mismatch');
    const data={contract:'fcr/awareness-window@1',scope:{project:scope.project,repository:scope.repository,environment:scope.environment},anchor:{sequence:anchor.sequence,hash:anchor.hash},through,end,entries};
    return Object.freeze({end,bytes:wire(data)});
  }
  return Object.freeze({append,delta});
}
