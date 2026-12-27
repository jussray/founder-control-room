import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { INCIDENT_TRIAGE_SCHEMA, INCIDENT_VALIDATION_RULES, incidentManifestHash, validateIncidentManifest, previewIncidentTriage, evaluateIncidentTriage, evaluatePortfolioIncidentTriage, type IncidentManifest, type IncidentCheck, type TrustedIncidentReaders, type TriageResult } from '../incidentTriage.js';
const now=Date.parse('2026-12-01T12:00:00.000Z');
const observedAt=new Date(now-1000).toISOString();
const head='1'.repeat(40);
const event='2'.repeat(64), incident='3'.repeat(64);
function manifest(product:string):IncidentManifest{
  return {schemaVersion:INCIDENT_TRIAGE_SCHEMA,product,checks:Object.entries(INCIDENT_VALIDATION_RULES).filter(([,r])=>r.product===product).map(([id,r])=>({checkId:id,product,priority:r.priority,validationRule:{type:r.type,endpoint:'registered:'+id,expected:r.expected},failAction:r.failAction,retryLimit:r.retryLimit,dependsOn:[...r.requiredDependencies],description:'Check current approved evidence',evidenceKind:r.evidenceKind,lastRun:null,lastResult:'pending'}))};
}
function obs(m:IncidentManifest,c:IncidentCheck,status:TriageResult,fields:Record<string,unknown>={}){
  return {checkId:c.checkId,product:c.product,headSha:head,manifestHash:incidentManifestHash(m),evidenceKind:c.evidenceKind,status,observedAt,incidentKey:incident,sourceEventHash:event,...fields};
}
function readers(m:IncidentManifest,results:Record<string,TriageResult>,extra:Record<string,Record<string,unknown>>={},retryCount:number|null=null){
  const calls:string[]=[],attemptCalls:string[]=[];
  const input:TrustedIncidentReaders={
    readManifestSource:async()=>({product:m.product,headSha:head,manifestHash:incidentManifestHash(m),observedAt}),
    observationReaders:Object.fromEntries(m.checks.map(c=>[c.checkId,async()=>{calls.push(c.checkId);return obs(m,c,results[c.checkId]??'UNKNOWN',extra[c.checkId]);}])),
    readRetryAttempts:async(c,o)=>{attemptCalls.push(c.checkId);return retryCount===null?null:{checkId:c.checkId,product:c.product,headSha:head,manifestHash:o.manifestHash,incidentKey:o.incidentKey,sourceEventHash:o.sourceEventHash,observedAt,count:retryCount};},
  };
  return {input,calls,attemptCalls};
}
describe('FCR incident triage v2',()=>{
  it('pins the one canonical structural schema and forbids static observed results',()=>{
    const schema=JSON.parse(readFileSync(new URL('../../../.control-room/triage-contract.schema.json',import.meta.url),'utf8'));
    expect(schema.properties.schemaVersion.const).toBe(INCIDENT_TRIAGE_SCHEMA);
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.checks.items.additionalProperties).toBe(false);
    expect(schema.properties.checks.items.properties.lastResult).toEqual({const:'pending'});
  });
  it('accepts only the complete exact product-owned registry and inert sentinel fields',()=>{
    for(const p of ['chief','sol','promptos'])expect(validateIncidentManifest(manifest(p),p).checks.length).toBe(manifest(p).checks.length);
    const m=manifest('chief');expect(()=>validateIncidentManifest({...m,checks:[m.checks[0]]},'chief')).toThrow();
    expect(()=>validateIncidentManifest({...m,checks:[...m.checks,m.checks[0]]},'chief')).toThrow();
    expect(()=>validateIncidentManifest(m,'sol')).toThrow();
    const c=m.checks[0];
    for(const changed of [{...c,priority:'P2'},{...c,product:'sol'},{...c,validationRule:{...c.validationRule,endpoint:'https://example.invalid'}},{...c,validationRule:{...c.validationRule,expected:'true'}},{...c,lastResult:'PASS'},{...c,lastRun:observedAt},{...c,retryLimit:4},{...c,description:'curl https://example.invalid'},{...c,permission:true}]){
      expect(()=>validateIncidentManifest({...m,checks:[changed,...m.checks.slice(1)]},'chief')).toThrow();
    }
  });
  it('rejects unknown dependencies, omitted mandatory upstreams and cycles',()=>{
    const m=manifest('chief');
    const seed=m.checks.find(c=>c.checkId==='chief.auth.integrity')!;
    for(const dep of ['chief.nonexistent','chief.auth.integrity','chief.signal.loop']){
      expect(()=>validateIncidentManifest({...m,checks:m.checks.map(c=>c===seed?{...c,dependsOn:[dep]}:c)},'chief')).toThrow();
    }
    expect(()=>validateIncidentManifest({...m,checks:m.checks.map(c=>c.checkId==='chief.signal.loop'?{...c,dependsOn:[]}:c)},'chief')).toThrow();
  });
  it('preview claims no source truth, rejects arbitrary current results, and holds downstream preparation',()=>{
    const r=previewIncidentTriage(manifest('chief'),'chief-ai-machine',head);
    expect(r.manifestSourceVerified).toBe(false);expect(r.checks.every(c=>c.lastResult==='UNKNOWN'&&c.lastRun===null)).toBe(true);
    expect(r.pauseNewDependentPreparation).toEqual(['chief.hallucination.drift','chief.signal.loop']);
    expect(r.executionAllowed).toBe(false);expect(r.killSwitchAuthorized).toBe(false);expect(r.retryAuthorized).toBe(false);
    expect(()=>previewIncidentTriage(manifest('chief'),'solcontinuity',head)).toThrow();
    expect(()=>previewIncidentTriage(manifest('chief'),'chief-ai-machine','0'.repeat(40))).toThrow();
  });
  it('missing or stale exact source evidence invokes no observation adapters',async()=>{
    const m=manifest('chief');const f=readers(m,{});
    const r=await evaluateIncidentTriage(m,'chief-ai-machine',head,{...f.input,readManifestSource:async()=>({product:m.product,headSha:head,manifestHash:incidentManifestHash(m),observedAt:new Date(now-1000000).toISOString()})},now);
    expect(r.manifestSourceVerified).toBe(false);expect(f.calls).toEqual([]);
  });
  it('P0 failure alone pauses transitive dependents and requests founder approval only',async()=>{
    const m=manifest('chief'),f=readers(m,{'chief.auth.integrity':'FAIL'});
    const r=await evaluateIncidentTriage(m,'chief-ai-machine',head,f.input,now);
    expect(f.calls).toEqual(['chief.auth.integrity']);expect(f.attemptCalls).toEqual([]);
    expect(r.checks[0].intent).toBe('FOUNDER_KILL_SWITCH_APPROVAL_REQUIRED');
    expect(r.checks.filter(c=>c.state==='BLOCKED_UPSTREAM').map(c=>c.checkId)).toEqual(['chief.hallucination.drift','chief.signal.loop']);
    expect(r.pauseNewDependentPreparation).toEqual(['chief.hallucination.drift','chief.signal.loop']);
    expect(r.founderApprovalGranted).toBe(false);expect(r.killSwitchAuthorized).toBe(false);
  });
  it('UNKNOWN and DEGRADED upstream stop observed downstream evaluation',async()=>{
    for(const status of ['UNKNOWN','DEGRADED'] as const){
      const m=manifest('sol'),f=readers(m,{'sol.soulcoat.binding':status});
      const r=await evaluateIncidentTriage(m,'solcontinuity',head,f.input,now);
      expect(f.calls).toEqual(['sol.soulcoat.binding']);
      expect(r.checks.find(c=>c.checkId==='sol.mood.consistency')?.state).toBe('BLOCKED_UPSTREAM');
    }
  });
  it('source-support, wrong head, future date or wrong manifest hash never pass a runtime check',async()=>{
    for(const invalid of [{evidenceKind:'source'},{headSha:'a'.repeat(40)},{observedAt:new Date(now+1000).toISOString()},{manifestHash:'a'.repeat(64)},{status:true}]){
      const m=manifest('chief'),f=readers(m,{'chief.auth.integrity':'PASS'},{'chief.auth.integrity':invalid});
      const r=await evaluateIncidentTriage(m,'chief-ai-machine',head,f.input,now);
      expect(r.checks[0].lastResult).toBe('UNKNOWN');expect(f.calls).toEqual(['chief.auth.integrity']);
    }
  });
  it('groups only failures with exact shared source and event identity and uses dependency blast radius',async()=>{
    const m=manifest('chief');const results={'chief.auth.integrity':'PASS','chief.hallucination.drift':'FAIL','chief.signal.loop':'FAIL'} as const;
    const same=readers(m,results);const r=await evaluateIncidentTriage(m,'chief-ai-machine',head,same.input,now);
    expect(r.queue.length).toBe(1);expect(r.queue[0].checkIds).toEqual(['chief.hallucination.drift','chief.signal.loop']);
    const different=readers(m,results,{'chief.signal.loop':{sourceEventHash:'4'.repeat(64)}});
    expect((await evaluateIncidentTriage(m,'chief-ai-machine',head,different.input,now)).queue.length).toBe(2);
    const absent=readers(m,results,{'chief.signal.loop':{sourceEventHash:null,incidentKey:null}});
    expect((await evaluateIncidentTriage(m,'chief-ai-machine',head,absent.input,now)).queue.length).toBe(2);
  });
  it('uses authorized exact retry ledger only; exhausted retries escalate one priority and alert without switch',async()=>{
    const m=manifest('promptos');const results={'promptos.dns.alignment':'PASS','promptos.content.match':'PASS','promptos.cache.fresh':'FAIL'} as const;
    for(const [count,intent,p] of [[null,'ALERT','P2'],[2,'FOUNDER_RETRY_APPROVAL_REQUIRED','P2'],[3,'ALERT','P1']] as const){
      const f=readers(m,results,{},count);const r=await evaluateIncidentTriage(m,'promptos',head,f.input,now);const cache=r.checks.find(c=>c.checkId==='promptos.cache.fresh')!;
      expect(cache.retryAttempts).toBe(count);expect(cache.intent).toBe(intent);expect(cache.effectivePriority).toBe(p);expect(r.retryAuthorized).toBe(false);expect(r.killSwitchAuthorized).toBe(false);
    }
  });
  it('missing rule reader and wrong retry ledger identity remain unknown and non-authorizing',async()=>{
    const m=manifest('promptos'),r0=readers(m,{'promptos.dns.alignment':'PASS','promptos.content.match':'PASS','promptos.cache.fresh':'FAIL'});
    const r=await evaluateIncidentTriage(m,'promptos',head,{...r0.input,observationReaders:{'promptos.dns.alignment':r0.input.observationReaders['promptos.dns.alignment']!, 'promptos.cache.fresh':r0.input.observationReaders['promptos.cache.fresh']!},readRetryAttempts:async(c,o)=>({checkId:c.checkId,product:c.product,headSha:head,manifestHash:'a'.repeat(64),incidentKey:o.incidentKey,sourceEventHash:o.sourceEventHash,observedAt,count:3})},now);
    expect(r.checks.find(c=>c.checkId==='promptos.content.match')?.lastResult).toBe('UNKNOWN');
    expect(r.checks.find(c=>c.checkId==='promptos.cache.fresh')?.retryAttempts).toBe(null);
    expect(r.checks.find(c=>c.checkId==='promptos.cache.fresh')?.intent).toBe('ALERT');
  });
  it('alert-only exhausted observation ledger escalates at most one priority and cannot become a kill action',async()=>{
    const m=manifest('sol'),f=readers(m,{'sol.soulcoat.binding':'FAIL'},{},2);
    const r=await evaluateIncidentTriage(m,'solcontinuity',head,f.input,now);const binding=r.checks.find(c=>c.checkId==='sol.soulcoat.binding')!;
    expect(binding.effectivePriority).toBe('P0');expect(binding.intent).toBe('ALERT');expect(binding.founderApprovalRequired).toBe(false);expect(r.killSwitchAuthorized).toBe(false);expect(r.pauseNewDependentPreparation).toEqual(['sol.mood.consistency']);
  });
  it('all exact current trusted PASS results yield an empty queue, never release authority',async()=>{
    const m=manifest('promptos'),f=readers(m,Object.fromEntries(m.checks.map(c=>[c.checkId,'PASS'])) as Record<string,TriageResult>);
    const r=await evaluateIncidentTriage(m,'promptos',head,f.input,now);
    expect(r.checks.every(c=>c.lastResult==='PASS')).toBe(true);expect(r.queue).toEqual([]);expect(r.executionAllowed).toBe(false);expect(r.mutationAuthorized).toBe(false);
  });
});

describe('FCR portfolio incident triage ranking',()=>{
  function target(product:string,results:Record<string,TriageResult>={}){
    const raw=manifest(product),f=readers(raw,results);return {raw,projectSlug:product,headSha:head,readers:f.input,calls:f.calls};
  }
  it('ranks Chief P0 then PromptOS P1 then SOL P2 across independently observed product checks',async()=>{
    const chief=target('chief',{'chief.auth.integrity':'FAIL'});
    const prompt=target('promptos',{'promptos.dns.alignment':'FAIL','promptos.cache.fresh':'PASS'});
    const sol=target('sol',{'sol.soulcoat.binding':'PASS','sol.mood.consistency':'DEGRADED'});
    const rows=[sol,chief,prompt].map(({raw,projectSlug,headSha,readers})=>({raw,projectSlug,headSha,readers}));
    const r=await evaluatePortfolioIncidentTriage(rows,now);
    expect(r.coverage).toEqual({expectedProducts:3,providedProducts:3,sourceVerifiedProducts:3,missingProducts:[]});
    expect(r.queue[0]).toMatchObject({product:'chief',priority:'P0',checkIds:['chief.auth.integrity'],affectedProducts:['chief'],affectedChecks:['chief.auth.integrity','chief.hallucination.drift','chief.signal.loop']});
    expect(r.queue.findIndex(q=>q.checkIds.includes('promptos.dns.alignment'))).toBeLessThan(r.queue.findIndex(q=>q.checkIds.includes('sol.mood.consistency')));
    expect(r.queue.at(-1)).toMatchObject({product:'sol',priority:'P2',checkIds:['sol.mood.consistency']});
    expect(chief.calls).toEqual(['chief.auth.integrity']);
    expect(prompt.calls).not.toContain('promptos.content.match');
    expect(r.crossProductCorrelation).toBe('UNRESOLVED');
    expect(r.queue.every(q=>q.affectedProducts.length===1&&q.affectedProducts[0]===q.product)).toBe(true);
    expect(r.pauseNewDependentPreparation).toEqual([{product:'chief',checkId:'chief.hallucination.drift'},{product:'chief',checkId:'chief.signal.loop'}]);
    expect(r.executionAllowed||r.mutationAuthorized||r.retryAuthorized||r.killSwitchAuthorized||r.founderApprovalGranted).toBe(false);
    expect((await evaluatePortfolioIncidentTriage(rows.slice().reverse(),now)).queue).toEqual(r.queue);
  });
  it('missing product and unverified source never disappear into a green portfolio',async()=>{
    const sol=target('sol',{'sol.soulcoat.binding':'UNKNOWN'});
    const r=await evaluatePortfolioIncidentTriage([{raw:manifest('promptos'),projectSlug:'promptos',headSha:head},{raw:sol.raw,projectSlug:'sol',headSha:head,readers:sol.readers}],now);
    expect(r.coverage).toEqual({expectedProducts:3,providedProducts:2,sourceVerifiedProducts:1,missingProducts:['chief']});
    expect(r.products.find(p=>p.product==='chief')).toMatchObject({headSha:null,status:'MISSING_PRODUCT_SOURCE',projection:null});
    expect(r.queue[0]).toMatchObject({product:'chief',headSha:null,priority:'P0',status:'MISSING_PRODUCT_SOURCE',blastRadius:[]});
    expect(r.products.find(p=>p.product==='promptos')?.projection?.checks.every(c=>c.lastResult==='UNKNOWN')).toBe(true);
    expect(r.products.find(p=>p.product==='sol')?.projection?.checks.find(c=>c.checkId==='sol.mood.consistency')).toMatchObject({state:'BLOCKED_UPSTREAM',lastResult:'UNKNOWN'});
    expect(r.products.find(p=>p.product==='sol')?.status).toBe('INCOMPLETE');
    expect(r.products.find(p=>p.product==='promptos')?.status).toBe('MANIFEST_SOURCE_UNVERIFIED');
  });
  it('rejects duplicate alias, bogus result, foreign product, arbitrary endpoint and cross-product dependency before reads',async()=>{
    const chief=target('chief');const {calls,...good}=chief;
    const prompt=manifest('promptos');
    for(const rows of [
      [good,{...good,projectSlug:'chief-ai-machine'}],
      [{...good,projection:{checks:[]}}],
      [{...good,projectSlug:'foreign'}],
      [good,{raw:{...prompt,checks:prompt.checks.map(c=>({...c,validationRule:{...c.validationRule,endpoint:'https://example.invalid'}}))},projectSlug:'promptos',headSha:head}],
      [good,{raw:{...prompt,checks:prompt.checks.map(c=>({...c,dependsOn:['chief.auth.integrity']}))},projectSlug:'promptos',headSha:head}],
    ]){await expect(evaluatePortfolioIncidentTriage(rows,now)).rejects.toThrow();}
    expect(calls).toEqual([]);
  });
});

describe('FCR exact registered dependency graph',()=>{
  it('rejects extra intra-product dependency that would block higher priority before any source or observation reads',async()=>{
    const raw=manifest('promptos');const f=readers(raw,{});let sourceReads=0;
    const forged={...raw,checks:raw.checks.map(c=>c.checkId==='promptos.dns.alignment'?{...c,dependsOn:['promptos.cache.fresh']}:c)};
    const input={...f.input,readManifestSource:async()=>{sourceReads++;return f.input.readManifestSource();}};
    expect(()=>validateIncidentManifest(forged,'promptos')).toThrow();
    await expect(evaluateIncidentTriage(forged,'promptos',head,input,now)).rejects.toThrow();
    await expect(evaluatePortfolioIncidentTriage([{raw:forged,projectSlug:'promptos',headSha:head,readers:input}],now)).rejects.toThrow();
    expect(sourceReads).toBe(0);expect(f.calls).toEqual([]);
  });
  it('marks complete observed FAIL or DEGRADED as evaluated but never ready',async()=>{
    const raw=manifest('sol'),f=readers(raw,{'sol.soulcoat.binding':'PASS','sol.mood.consistency':'DEGRADED'});
    const r=await evaluatePortfolioIncidentTriage([{raw,projectSlug:'sol',headSha:head,readers:f.input}],now);
    expect(r.products.find(p=>p.product==='sol')?.status).toBe('EVALUATED');
    expect(r.queue.some(q=>q.checkIds.includes('sol.mood.consistency'))).toBe(true);
    expect(r.executionAllowed).toBe(false);
  });
});
