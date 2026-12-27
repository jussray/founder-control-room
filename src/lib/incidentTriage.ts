import { createHash } from 'node:crypto';

export const INCIDENT_TRIAGE_SCHEMA = 'fcr.incident-triage/v2' as const;
export type TriagePriority = 'P0' | 'P1' | 'P2';
export type TriageEvidenceKind = 'source' | 'runtime' | 'provider' | 'evaluation';
export type TriageFailAction = 'alert' | 'auto-retry' | 'kill-switch';
export type TriageResult = 'PASS' | 'FAIL' | 'UNKNOWN' | 'DEGRADED';

export type TriageRuleType = 'http'|'dns'|'cache'|'binding'|'logic';
export interface ValidationRule {type:TriageRuleType;endpoint:string;expected:string}
export interface IncidentCheck {
  checkId: string; product: string; priority: TriagePriority;
  validationRule: ValidationRule; failAction: TriageFailAction; retryLimit: number;
  dependsOn: string[]; description: string; evidenceKind: TriageEvidenceKind;
  lastRun?:null; lastResult?:'pending';
}
export interface IncidentManifest {
  schemaVersion: typeof INCIDENT_TRIAGE_SCHEMA; product: string; checks: IncidentCheck[];
}
type Rule = Readonly<Pick<IncidentCheck, 'product' | 'priority' | 'evidenceKind' | 'failAction' | 'retryLimit'> & { type:TriageRuleType; expected:string; requiredDependencies: readonly string[] }>;
/** Server-owned reviewed rule identity catalog. Matching an ID is not proof
 * that a live evaluator exists. Never construct this registry from MCP input. */
export const INCIDENT_VALIDATION_RULES: Readonly<Record<string, Rule>> = Object.freeze({
  'chief.auth.integrity': Object.freeze({product:'chief',priority:'P0',evidenceKind:'runtime',failAction:'kill-switch',retryLimit:1,type:'http',expected:"Authenticated identity and unauthorized denial match the current runtime contract",requiredDependencies:Object.freeze([])}),
  'chief.hallucination.drift': Object.freeze({product:'chief',priority:'P1',evidenceKind:'evaluation',failAction:'alert',retryLimit:3,type:'logic',expected:"Current evaluation passes the approved factuality threshold",requiredDependencies:Object.freeze(["chief.auth.integrity"])}),
  'chief.signal.loop': Object.freeze({product:'chief',priority:'P1',evidenceKind:'runtime',failAction:'auto-retry',retryLimit:3,type:'logic',expected:"Current signal loop completes with an exact evidence receipt",requiredDependencies:Object.freeze(["chief.auth.integrity"])}),
  'sol.soulcoat.binding': Object.freeze({product:'sol',priority:'P1',evidenceKind:'runtime',failAction:'alert',retryLimit:2,type:'binding',expected:"Current runtime resolves the approved SoulCoat binding",requiredDependencies:Object.freeze([])}),
  'sol.mood.consistency': Object.freeze({product:'sol',priority:'P2',evidenceKind:'evaluation',failAction:'alert',retryLimit:3,type:'logic',expected:"Current evaluation meets the approved mood consistency rubric",requiredDependencies:Object.freeze(["sol.soulcoat.binding"])}),
  'promptos.dns.alignment': Object.freeze({product:'promptos',priority:'P1',evidenceKind:'provider',failAction:'alert',retryLimit:2,type:'dns',expected:"Current provider records match the approved PromptOS route",requiredDependencies:Object.freeze([])}),
  'promptos.content.match': Object.freeze({product:'promptos',priority:'P1',evidenceKind:'runtime',failAction:'alert',retryLimit:2,type:'http',expected:"Current runtime matches the approved PromptOS screen and source",requiredDependencies:Object.freeze(["promptos.dns.alignment"])}),
  'promptos.cache.fresh': Object.freeze({product:'promptos',priority:'P2',evidenceKind:'evaluation',failAction:'auto-retry',retryLimit:3,type:'cache',expected:"Current cache evaluation meets the approved freshness contract",requiredDependencies:Object.freeze([])}),
});
const ID = /^[a-z0-9][a-z0-9.-]{0,119}$/;
const PRODUCT = /^[a-z0-9][a-z0-9-]{0,79}$/;
const SHA = /^[a-f0-9]{40}$/;
const HASH = /^[a-f0-9]{64}$/;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const PRIORITIES: readonly TriagePriority[] = ['P0','P1','P2'];
const RESULTS = new Set<TriageResult>(['PASS','FAIL','UNKNOWN','DEGRADED']);
const MAX_CHECKS = 64;
const MAX_RECEIPT_AGE_MS = 15 * 60_000;
type JsonRecord = Record<string, unknown>;

function shape(v: unknown, names: readonly string[]): v is JsonRecord {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return false;
  const keys = Reflect.ownKeys(v);
  if (keys.length !== names.length || keys.some(k => typeof k !== 'string' || !names.includes(k))) return false;
  const ds = Object.getOwnPropertyDescriptors(v);
  return names.every(k => Object.hasOwn(ds,k) && ds[k].enumerable && Object.hasOwn(ds[k],'value') && ds[k].value !== undefined);
}
function array(v: unknown, max: number): v is unknown[] {
  if (!Array.isArray(v) || Object.getPrototypeOf(v)!==Array.prototype || v.length>max || Reflect.ownKeys(v).length!==v.length+1) return false;
  const ds=Object.getOwnPropertyDescriptors(v);
  for(let i=0;i<v.length;i++){const d=ds[String(i)];if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return false;}
  return true;
}
function description(v: unknown): v is string {
  return typeof v==='string' && v.length>=1 && v.length<=180 && v===v.trim()
    && /^[\p{L}\p{N} ,.:;()'/-]+$/u.test(v)
    && !/(?:https?:|www\.|:\/\/|\bbearer\s+[a-z0-9_-]{8,}|\bsk-[a-z0-9]|\b(?:curl|wget|sudo|bash|npm run|npx|git push|wrangler deploy)\b)/i.test(v);
}
function validHead(v: unknown): v is string {return typeof v==='string'&&SHA.test(v)&&!/^0{40}$/.test(v);}
function validHash(v: unknown): v is string {return typeof v==='string'&&HASH.test(v)&&!/^0{64}$/.test(v);}
function timestamp(v: unknown): v is string {return typeof v==='string'&&TIME.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;}
function fresh(v: unknown, now: number): v is string {return timestamp(v)&&Date.parse(v)<=now&&now-Date.parse(v)<=MAX_RECEIPT_AGE_MS;}
function fail(): never {throw Error('Invalid or unregistered incident triage manifest');}
export function incidentProductForProject(projectSlug: string): string {
  return projectSlug==='chief-ai-machine'?'chief':projectSlug==='solcontinuity'?'sol':projectSlug;
}

/** Strict data-only validator; caller cannot register rules or supply results. */
export function validateIncidentManifest(value: unknown, expectedProduct: string): IncidentManifest {
  if(!PRODUCT.test(expectedProduct)||!shape(value,['schemaVersion','product','checks'])||value.schemaVersion!==INCIDENT_TRIAGE_SCHEMA||value.product!==expectedProduct||!array(value.checks,MAX_CHECKS)||value.checks.length===0)fail();
  const checks:IncidentCheck[]=[];
  for(const v of value.checks){
    const required=['checkId','product','priority','validationRule','failAction','retryLimit','dependsOn','description','evidenceKind'];
    if(!shape(v,required)&&!shape(v,[...required,'lastRun','lastResult']))fail();
    const hasSentinels=Object.hasOwn(v,'lastRun');
    if((hasSentinels&&(v.lastRun!==null||v.lastResult!=='pending'))
       ||typeof v.checkId!=='string'||!ID.test(v.checkId)||!v.checkId.startsWith(expectedProduct+'.')
       ||v.product!==expectedProduct||!Object.hasOwn(INCIDENT_VALIDATION_RULES,v.checkId))fail();
    const rule=INCIDENT_VALIDATION_RULES[v.checkId];
    const deps = v.dependsOn;
    if(!shape(v.validationRule,['type','endpoint','expected'])||v.validationRule.type!==rule.type||v.validationRule.endpoint!==`registered:${v.checkId}`||v.validationRule.expected!==rule.expected)fail();
    if(rule.product!==expectedProduct||v.priority!==rule.priority||v.evidenceKind!==rule.evidenceKind||v.failAction!==rule.failAction||v.retryLimit!==rule.retryLimit
       ||!array(deps,MAX_CHECKS)||!deps.every(x=>typeof x==='string'&&ID.test(x)&&x.startsWith(expectedProduct+'.'))
       ||new Set(deps).size!==deps.length||deps.length!==rule.requiredDependencies.length||!rule.requiredDependencies.every(x=>deps.includes(x))||!description(v.description))fail();
    checks.push({checkId:v.checkId,product:expectedProduct,priority:rule.priority,validationRule:{type:rule.type,endpoint:`registered:${v.checkId}`,expected:rule.expected},failAction:rule.failAction,retryLimit:rule.retryLimit,dependsOn:[...deps] as string[],description:v.description,evidenceKind:rule.evidenceKind,...(hasSentinels?{lastRun:null,lastResult:'pending' as const}:{})});
  }
  const expectedIds=Object.entries(INCIDENT_VALIDATION_RULES).filter(([,r])=>r.product===expectedProduct).map(([id])=>id);
  if(expectedIds.length!==checks.length||expectedIds.some(id=>!checks.some(c=>c.checkId===id)))fail();
  const byId=new Map(checks.map(c=>[c.checkId,c]));
  if(byId.size!==checks.length||checks.some(c=>c.dependsOn.some(d=>!byId.has(d)||d===c.checkId)))fail();
  const active=new Set<string>(), done=new Set<string>();
  function visit(id:string){if(active.has(id))fail();if(done.has(id))return;active.add(id);for(const d of byId.get(id)!.dependsOn)visit(d);active.delete(id);done.add(id);}
  for(const c of checks)visit(c.checkId);
  return {schemaVersion:INCIDENT_TRIAGE_SCHEMA,product:expectedProduct,checks};
}
export function incidentManifestHash(m: IncidentManifest): string {
  const checked=validateIncidentManifest(m,m.product);
  return createHash('sha256').update(JSON.stringify([checked.schemaVersion,checked.product,...checked.checks.slice().sort((a,b)=>a.checkId.localeCompare(b.checkId)).map(c=>[c.checkId,c.product,c.priority,[c.validationRule.type,c.validationRule.endpoint,c.validationRule.expected],c.failAction,c.retryLimit,[...c.dependsOn].sort(),c.description,c.evidenceKind,Object.hasOwn(c,'lastRun')])])).digest('hex');
}

type Observation = {checkId:string;product:string;headSha:string;manifestHash:string;evidenceKind:TriageEvidenceKind;status:TriageResult;observedAt:string;incidentKey:string|null;sourceEventHash:string|null};
export interface TrustedIncidentReaders {
  /** These dependencies must be assembled by trusted FCR code, not requests. */
  readManifestSource(): Promise<unknown>;
  observationReaders: Readonly<Partial<Record<string, (check: Readonly<IncidentCheck>) => Promise<unknown>>>>;
  readRetryAttempts?(check: Readonly<IncidentCheck>, observation: Readonly<Observation>): Promise<unknown>;
}
type Intent = 'NONE'|'EVIDENCE_REQUIRED'|'ALERT'|'FOUNDER_RETRY_APPROVAL_REQUIRED'|'FOUNDER_KILL_SWITCH_APPROVAL_REQUIRED';
export interface TriageCheckProjection {
  checkId:string; priority:TriagePriority; effectivePriority:TriagePriority;
  lastRun:string|null; lastResult:TriageResult; state:'OBSERVED'|'EVIDENCE_UNKNOWN'|'BLOCKED_UPSTREAM';
  blockedBy:string[]; blastRadius:string[]; retryAttempts:number|null; intent:Intent;
  founderApprovalRequired:boolean; pauseNewPreparation:boolean;
}
function observation(v:unknown,c:IncidentCheck,headSha:string,manifestHash:string,now:number): Observation|null {
  if(!shape(v,['checkId','product','headSha','manifestHash','evidenceKind','status','observedAt','incidentKey','sourceEventHash'])||v.checkId!==c.checkId||v.product!==c.product||v.headSha!==headSha||v.manifestHash!==manifestHash||v.evidenceKind!==c.evidenceKind
     ||typeof v.status!=='string'||!RESULTS.has(v.status as TriageResult)||!fresh(v.observedAt,now)||!((v.incidentKey===null&&v.sourceEventHash===null)||(validHash(v.incidentKey)&&validHash(v.sourceEventHash))))return null;
  return {...v} as Observation;
}
function attempts(v:unknown,c:IncidentCheck,o:Observation,now:number): number|null {
  if(!shape(v,['checkId','product','headSha','manifestHash','incidentKey','sourceEventHash','observedAt','count'])||v.checkId!==c.checkId||v.product!==c.product||v.headSha!==o.headSha||v.manifestHash!==o.manifestHash||v.incidentKey!==o.incidentKey||v.sourceEventHash!==o.sourceEventHash||!o.incidentKey||!fresh(v.observedAt,now)||!Number.isSafeInteger(v.count)||Number(v.count)<0||Number(v.count)>100000)return null;
  return Number(v.count);
}
function blast(checks:IncidentCheck[],id:string):string[]{
  const out=new Set<string>();function walk(key:string){for(const c of checks)if(c.dependsOn.includes(key)&&!out.has(c.checkId)){out.add(c.checkId);walk(c.checkId);}}walk(id);return [...out].sort();
}
function priority(p:TriagePriority):number{return PRIORITIES.indexOf(p);}
function groupKey(o:Observation|null,c:IncidentCheck):string{return o&&o.status==='FAIL'&&o.incidentKey&&o.sourceEventHash?createHash('sha256').update(JSON.stringify([o.product,o.headSha,o.incidentKey,o.sourceEventHash])).digest('hex'):c.checkId;}
function output(m:IncidentManifest,head:string,verified:boolean,rows:TriageCheckProjection[],groups:Map<string,TriageCheckProjection[]>){
  const queue=[...groups.values()].map(entries=>{
    const ranked=entries.slice().sort((a,b)=>priority(a.effectivePriority)-priority(b.effectivePriority)||b.blastRadius.length-a.blastRadius.length||a.checkId.localeCompare(b.checkId));
    const effectivePriority=ranked[0].effectivePriority;
    const blastRadius=[...new Set(entries.flatMap(e=>e.blastRadius))].sort();
    return {checkIds:entries.map(e=>e.checkId).sort(),priority:effectivePriority,blastRadius,queue:effectivePriority==='P0'?'IMMEDIATE_FOUNDER_REVIEW':effectivePriority==='P1'?'REVIEW_QUEUE':'SUMMARY_ONLY'};
  }).sort((a,b)=>priority(a.priority)-priority(b.priority)||b.blastRadius.length-a.blastRadius.length||a.checkIds.join(',').localeCompare(b.checkIds.join(',')));
  return {schemaVersion:INCIDENT_TRIAGE_SCHEMA,product:m.product,headSha:head,manifestSourceVerified:verified,checks:rows,queue,
    pauseNewDependentPreparation:[...new Set(rows.filter(r=>r.pauseNewPreparation).flatMap(r=>r.blastRadius))].sort(),
    executionAllowed:false as const,mutationAuthorized:false as const,retryAuthorized:false as const,killSwitchAuthorized:false as const,founderApprovalGranted:false as const};
}
function base(c:IncidentCheck,m:IncidentManifest):TriageCheckProjection{return {checkId:c.checkId,priority:c.priority,effectivePriority:c.priority,lastRun:null,lastResult:'UNKNOWN',state:'EVIDENCE_UNKNOWN',blockedBy:[],blastRadius:blast(m.checks,c.checkId),retryAttempts:null,intent:'EVIDENCE_REQUIRED',founderApprovalRequired:false,pauseNewPreparation:c.priority==='P0'};}

/** MCP preview NEVER takes caller observations. Product source or head truth is not claimed. */
export function previewIncidentTriage(raw:unknown,projectSlug:string,headSha:string){
  if(!validHead(headSha))throw Error('Invalid exact triage head');
  const m=validateIncidentManifest(raw,incidentProductForProject(projectSlug));
  const rows:TriageCheckProjection[]=[],groups=new Map<string,TriageCheckProjection[]>(),done=new Map<string,TriageCheckProjection>();
  function visit(c:IncidentCheck){if(done.has(c.checkId))return;for(const d of c.dependsOn)visit(m.checks.find(x=>x.checkId===d)!);const r=base(c,m);if(c.dependsOn.length){r.state='BLOCKED_UPSTREAM';r.blockedBy=[...c.dependsOn].sort();}done.set(c.checkId,r);rows.push(r);groups.set(c.checkId,[r]);}
  for(const c of m.checks.slice().sort((a,b)=>a.checkId.localeCompare(b.checkId)))visit(c);
  return output(m,headSha,false,rows,groups);
}

/** Trusted internal bounded readers only; no caller-supplied evaluator/receipt
 * in MCP. Missing or malformed manifest evidence prevents every observation read.
 * No retry, switch, dispatch, persistence, or consequential authority exists here. */
export async function evaluateIncidentTriage(raw:unknown,projectSlug:string,headSha:string,readers:TrustedIncidentReaders|undefined,now=Date.now()){
  if(!validHead(headSha)||!Number.isFinite(now))throw Error('Invalid exact triage context');
  const m=validateIncidentManifest(raw,incidentProductForProject(projectSlug));
  const manifestHash=incidentManifestHash(m);
  let source:unknown=null;try{source=await readers?.readManifestSource();}catch{}
  const verified=shape(source,['product','headSha','manifestHash','observedAt'])&&source.product===m.product&&source.headSha===headSha&&source.manifestHash===manifestHash&&fresh(source.observedAt,now);
  if(!verified||!readers)return previewIncidentTriage(m,projectSlug,headSha);
  const done=new Map<string,TriageCheckProjection>(),rows:TriageCheckProjection[]=[],groups=new Map<string,TriageCheckProjection[]>();
  async function visit(c:IncidentCheck):Promise<void>{
    if(done.has(c.checkId))return;
    for(const d of c.dependsOn)await visit(m.checks.find(x=>x.checkId===d)!);
    const r=base(c,m);const blockedBy=c.dependsOn.filter(d=>done.get(d)?.lastResult!=='PASS').sort();let o:Observation|null=null;
    if(blockedBy.length){r.state='BLOCKED_UPSTREAM';r.blockedBy=blockedBy;}
    else {
      try{
        const registry=readers!.observationReaders;
        const read=registry&&Object.hasOwn(registry,c.checkId)?registry[c.checkId]:undefined;
        if(typeof read==='function')o=observation(await read(Object.freeze({...c,validationRule:{...c.validationRule},dependsOn:[...c.dependsOn]})),c,headSha,manifestHash,now);
      }catch{}
      if(o){r.lastRun=o.observedAt;r.lastResult=o.status;r.state=o.status==='UNKNOWN'?'EVIDENCE_UNKNOWN':'OBSERVED';}
      if(o?.status==='PASS'){r.intent='NONE';r.pauseNewPreparation=false;}
      else if(o?.status==='FAIL'){
        r.intent='ALERT';
        if(c.failAction==='kill-switch'){r.intent='FOUNDER_KILL_SWITCH_APPROVAL_REQUIRED';r.founderApprovalRequired=true;}
        if(c.failAction!=='kill-switch'){
          try{r.retryAttempts=attempts(await readers!.readRetryAttempts?.(Object.freeze({...c,dependsOn:[...c.dependsOn]}),Object.freeze({...o})),c,o,now);}catch{}
          if(r.retryAttempts!==null&&r.retryAttempts>=c.retryLimit){r.effectivePriority=PRIORITIES[Math.max(0,priority(c.priority)-1)];r.intent='ALERT';}
          else if(r.retryAttempts!==null&&c.failAction==='auto-retry'){r.intent='FOUNDER_RETRY_APPROVAL_REQUIRED';r.founderApprovalRequired=true;}
        }
      } else if(o?.status==='DEGRADED') r.intent='ALERT';
    }
    r.pauseNewPreparation=r.effectivePriority==='P0'&&r.lastResult!=='PASS';
    done.set(c.checkId,r);rows.push(r);if(r.lastResult!=='PASS'){const k=groupKey(o,c);groups.set(k,[...(groups.get(k)??[]),r]);}
  }
  for(const c of m.checks.slice().sort((a,b)=>a.checkId.localeCompare(b.checkId)))await visit(c);
  return output(m,headSha,true,rows,groups);
}

/** Internal portfolio coordinator. Callers cannot submit projections or result rows.
 * The trusted source/observation adapters must be assembled by the server.
 * Product manifests are evaluated independently; cross-product causality and
 * dependencies require a separate independently validated correlation adapter. */
export interface TrustedIncidentPortfolioTarget {
  raw:unknown;
  projectSlug:string;
  headSha:string;
  readers?:TrustedIncidentReaders;
}
type PortfolioProductStatus = 'MISSING_PRODUCT_SOURCE'|'MANIFEST_SOURCE_UNVERIFIED'|'INCOMPLETE'|'EVALUATED';
type PortfolioQueueRow = {
  product:string; headSha:string|null; checkIds:string[]; priority:TriagePriority;
  blastRadius:string[]; affectedProducts:string[]; affectedChecks:string[];
  status:PortfolioProductStatus; queue:string;
};
export async function evaluatePortfolioIncidentTriage(targets:readonly TrustedIncidentPortfolioTarget[],now=Date.now()){
  if(!array(targets,MAX_CHECKS)||!Number.isFinite(now))throw Error('Invalid portfolio triage context');
  const products=[...new Set(Object.values(INCIDENT_VALIDATION_RULES).map(r=>r.product))].sort();
  const byProduct=new Map<string,TrustedIncidentPortfolioTarget>();
  // Complete validation precedes any adapter read, including duplicates and bad inputs.
  for(const value of targets){
    if(!shape(value,['raw','projectSlug','headSha'])&&!shape(value,['raw','projectSlug','headSha','readers']))throw Error('Invalid portfolio triage target');
    if(typeof value.projectSlug!=='string'||!PRODUCT.test(value.projectSlug)||!validHead(value.headSha))throw Error('Invalid portfolio triage target');
    const product=incidentProductForProject(value.projectSlug);
    if(!products.includes(product)||byProduct.has(product))throw Error('Unsupported or duplicate portfolio triage product');
    const raw=validateIncidentManifest(value.raw,product);
    byProduct.set(product,{raw,projectSlug:value.projectSlug,headSha:value.headSha,readers:value.readers as TrustedIncidentReaders|undefined});
  }
  const perProduct = await Promise.all(products.map(async product=>{
    const t=byProduct.get(product);
    if(!t){
      return {product,headSha:null,manifestSourceVerified:false,status:'MISSING_PRODUCT_SOURCE' as const,projection:null,
        missingCheckIds:Object.keys(INCIDENT_VALIDATION_RULES).filter(id=>INCIDENT_VALIDATION_RULES[id].product===product).sort()};
    }
    const projection=await evaluateIncidentTriage(t.raw,t.projectSlug,t.headSha,t.readers,now);
    return {product,headSha:t.headSha,manifestSourceVerified:projection.manifestSourceVerified,
      // EVALUATED is not a readiness or PASS claim; it only means every
      // required check has an observed result, including FAIL or DEGRADED.
      status:!projection.manifestSourceVerified?'MANIFEST_SOURCE_UNVERIFIED' as const:
        projection.checks.some(c=>c.state!=='OBSERVED'||c.lastResult==='UNKNOWN')?'INCOMPLETE' as const:'EVALUATED' as const,projection,missingCheckIds:[]};
  }));
  const queue:PortfolioQueueRow[]=[];
  for(const p of perProduct){
    if(p.projection){
      for(const q of p.projection.queue){
        queue.push({...q,product:p.product,headSha:p.headSha,status:p.status,affectedProducts:[p.product],affectedChecks:[...new Set([...q.checkIds,...q.blastRadius])].sort()});
      }
    }else{
      // Registry identities are known; the absent manifest supplies no dependency
      // evidence. Never fabricate a head, consumer relationship or PASS.
      for(const id of p.missingCheckIds){
        const rank=INCIDENT_VALIDATION_RULES[id].priority;
        queue.push({product:p.product,headSha:null,checkIds:[id],priority:rank,blastRadius:[],affectedProducts:[p.product],affectedChecks:[id],status:p.status,
          queue:rank==='P0'?'IMMEDIATE_FOUNDER_REVIEW':rank==='P1'?'REVIEW_QUEUE':'SUMMARY_ONLY'});
      }
    }
  }
  queue.sort((a,b)=>priority(a.priority)-priority(b.priority)||b.blastRadius.length-a.blastRadius.length||a.product.localeCompare(b.product)||a.checkIds.join(',').localeCompare(b.checkIds.join(',')));
  return {schemaVersion:INCIDENT_TRIAGE_SCHEMA,products:perProduct,queue,
    coverage:{expectedProducts:products.length,providedProducts:byProduct.size,sourceVerifiedProducts:perProduct.filter(p=>p.manifestSourceVerified).length,
      missingProducts:perProduct.filter(p=>p.status==='MISSING_PRODUCT_SOURCE').map(p=>p.product)},
    crossProductCorrelation:'UNRESOLVED' as const,
    pauseNewDependentPreparation:perProduct.flatMap(p=>(p.projection?.pauseNewDependentPreparation??[]).map(checkId=>({product:p.product,checkId}))),
    executionAllowed:false as const,mutationAuthorized:false as const,retryAuthorized:false as const,killSwitchAuthorized:false as const,founderApprovalGranted:false as const};
}
