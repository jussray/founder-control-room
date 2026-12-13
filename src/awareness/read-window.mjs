import { createHash } from 'node:crypto';
import { createAwarenessLedger } from './ledger.mjs';
import { ZERO_HASH, verifyWindow } from './envelope.mjs';
const MAX=9223372036854775807n;
const cursor=value=>typeof value==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(value)&&BigInt(value)<=MAX;
export function validateWindowRequest(value){
  if(!value||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==3)throw Error('invalid window request');
  const {since,through,limit}=value;
  if(!cursor(since)||!cursor(through)||!Number.isInteger(limit)||limit<1||limit>100||BigInt(through)<=BigInt(since)||BigInt(through)-BigInt(since)>BigInt(limit))throw Error('invalid bounded window');
  return Object.freeze({since,through,limit});
}
// Server-only read port. Scope, RPC and pinned verification key are supplied by the
// authenticated service, never by tool arguments. No private signing key needed.
export function createWindowReader({scope,rpc,ledgerKeyId,ledgerPublicKey}){
  const trusted=Object.freeze({...scope});
  const keys={ledgerKeyId,ledgerPublicKey};
  const ledger=createAwarenessLedger({rpc:async(name,args)=>{
    if(name!=='fcr_awareness_delta_v1')throw Error('read-only RPC port');
    return rpc(name,args);
  },...keys});
  return async input=>{
    const {since,through,limit}=validateWindowRequest(input);
    let anchor={sequence:'0',hash:ZERO_HASH};
    if(since!=='0'){
      const previous=(BigInt(since)-1n).toString();
      const r=await rpc('fcr_awareness_delta_v1',{p_project:trusted.project,p_repository:trusted.repository,p_environment:trusted.environment,p_since:previous,p_through:since});
      if(r?.error||!Array.isArray(r?.data)||r.data.length!==1)throw Error('signed anchor unavailable');
      const e=r.data[0];
      anchor=verifyWindow([e],{sequence:previous,hash:e.previousHash},trusted,keys);
    }
    const {bytes,end}=await ledger.delta({scope:trusted,anchor,through});
    return Object.freeze({contract:'fcr/awareness-read@1',since,through,limit,count:Number(BigInt(through)-BigInt(since)),windowBase64:bytes.toString('base64'),windowSha256:createHash('sha256').update(bytes).digest('hex'),end,authorizesExecution:false});
  };
}
