// Internal non-authorizing extension of the original MIP shadow pilot.
// Only trusted server composition may supply observations; this module does
// not verify external receipts, mount an endpoint, persist or execute.
import { evaluate, type AccessContext } from './future-you-me.js';
const KINDS = ['identity','scope','consent','evidence','harm','integrity','impact'] as const;
const SCOPE = ['tenantId','resourceId','action','requestDigest','routeId','environment'] as const;
const MAX_AGE = 120_000;
type Scope = Readonly<Record<typeof SCOPE[number],string>>;
type ShadowResult = Readonly<{verdict:'deny'|'review'|'candidate';reason:string;policyVersion:'7.1.0';authorizesExecution:false;durable:false}>;
const result=(verdict:ShadowResult['verdict'],reason:string):ShadowResult=>Object.freeze({
  verdict,reason,policyVersion:'7.1.0',authorizesExecution:false,durable:false,
});
const proofKeys = ['receiptId','observedAt','expiresAt',...SCOPE] as const;
const opaque=(value:unknown)=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{3,79}$/.test(value);
function exact(value:unknown,keys:readonly string[]):Record<string,unknown>|null {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)return null;
  const descriptors=Object.getOwnPropertyDescriptors(value);
  const own=Reflect.ownKeys(descriptors);
  if(own.length!==keys.length||own.some(k=>typeof k!=='string'||!keys.includes(k)))return null;
  const copy:Record<string,unknown>=Object.create(null);
  for(const key of keys){const d=descriptors[key];if(!d||!Object.hasOwn(d,'value')||!d.enumerable)return null;copy[key]=d.value;}
  return copy;
}
function fresh(record:Record<string,unknown>,now:number):boolean{
  const observed=record.observedAt,expires=record.expiresAt;
  return typeof observed==='number'&&Number.isSafeInteger(observed)&&observed>=0&&observed<=now&&now-observed<=MAX_AGE&&
    typeof expires==='number'&&Number.isSafeInteger(expires)&&expires>now&&expires-observed<=MAX_AGE;
}
function sameScope(record:Record<string,unknown>,scope:Scope):boolean{
  return SCOPE.every(k=>record[k]===scope[k]);
}
function scopeFor(ctx:AccessContext):Scope|null{
  if(ctx.route?.exposure!=='authenticated'||ctx.resource?.state!=='verified')return null;
  const scope={tenantId:ctx.resource.tenantId,resourceId:ctx.resource.resourceId,action:ctx.action,
    requestDigest:ctx.requestDigest,routeId:ctx.route.id,environment:ctx.route.environment};
  return SCOPE.every(k=>typeof scope[k]==='string'&&scope[k].length>0&&scope[k].length<=128)&&
    /^[a-f0-9]{64}$/.test(scope.requestDigest)?Object.freeze(scope):null;
}
/** The host must resolve the exact current durable revocation history from
 * its authoritative store. A shape-valid witness is not authentication.
 * A restored state is deliberately not considered an active grant here.
 * Never map heartbeat expiry to active, or use this result for an effect.
 */
export function evaluateMIPShadow(context:AccessContext, observations:unknown, accessHistory:unknown):ShadowResult{
  try{
    const ctx=structuredClone(context);
    // A task or shadow record cannot supply approval. The actual V7
    // evaluator remains unchanged; real approvals belong to its host.
    const decision=evaluate({...ctx,approval:{state:'missing'}});
    const scope=scopeFor(ctx);
    const state=exact(accessHistory,['state',...proofKeys]);
    // A recorded revocation is sticky even when another gate is awaiting
    // review; expiry or a missing heartbeat never restores it.
    if(scope&&state&&sameScope(state,scope)&&opaque(state.receiptId)&&state.state==='revoked')
      return result('deny','recorded_revocation');
    if(!decision.allowed){
      const review=decision.reason==='APPROVAL_REQUIRED'||decision.status===503||decision.reason==='UNKNOWN_ROUTE';
      return result(review?'review':'deny',decision.reason);
    }
    if(!scope||!Number.isSafeInteger(ctx.now))return result('review','exact_authenticated_scope_required');
    if(!state||!sameScope(state,scope)||!opaque(state.receiptId))return result('review','authoritative_history_required');
    // A validly shaped restored record still needs the existing canonical
    // host and independent verification, not this pilot.
    if(state.state!=='active'||!fresh(state,ctx.now))return result('review','current_access_history_required');
    if(!Array.isArray(observations)||observations.length!==KINDS.length)return result('review','missing_observations');
    const assessments=new Map<string,string>();
    const receipts=new Set<string>([state.receiptId as string]);
    for(const input of observations){
      const row=exact(input,['kind','status',...proofKeys]);
      if(!row||typeof row.kind!=='string'||!KINDS.includes(row.kind as typeof KINDS[number])||
        assessments.has(row.kind)||!['verified','blocked','unknown'].includes(row.status as string)||
        !sameScope(row,scope)||!opaque(row.receiptId)||receipts.has(row.receiptId as string)||!fresh(row,ctx.now))
        return result('review','invalid_or_duplicate_observation');
      receipts.add(row.receiptId as string);assessments.set(row.kind,row.status as string);
    }
    for(const kind of ['identity','scope','consent','harm'])if(assessments.get(kind)==='blocked')return result('deny',kind+'_constraint');
    if(KINDS.some(kind=>assessments.get(kind)!=='verified'))return result('review','independent_proof_or_human_review_required');
    return result('candidate','passed_shadow_checks_only');
  }catch{return result('review','trusted_context_unavailable')}
}
