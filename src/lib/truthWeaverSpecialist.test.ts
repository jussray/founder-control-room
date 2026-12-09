import { describe, expect, it, vi } from 'vitest';
import { requestTruthWeaverResearch } from './truthWeaverSpecialist.js';
const token='a'.repeat(48);
const input={project:'example',question:'What rules apply?',place:'Pennsylvania',shareWithModel:true};
const observedAt=new Date().toISOString();
const continuity={schema:'truth-weaver.continuity.v1',fingerprint:'b'.repeat(64),authority:'EVIDENCE_ONLY',authorizing:false,freshness:'FRESH',createdAt:observedAt,predecessor:null,staleReason:null};
const envelope={schema:'juss/truthweaver-research-response@v1',project:'example',authority:'advisory-only',mutationAuthorized:false,research:{researchStatus:'PARTIAL',authority:{status:'NON-AUTHORIZING'},continuity,generatedAt:observedAt}};
describe('TruthWeaver specialist client',()=>{
 it('does not send data without explicit consent or configured credential',async()=>{
  const fetcher=vi.fn();
  expect((await requestTruthWeaverResearch({...input,shareWithModel:false},token,fetcher)).status).toBe(400);
  expect((await requestTruthWeaverResearch(input,undefined,fetcher)).status).toBe(503);
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('rejects impossible or non-ISO dates before provider access',async()=>{
  const fetcher=vi.fn();
  for(const eventDate of ['2026-02-30','12/04/2026','2026-2-4']){
   const result=await requestTruthWeaverResearch({...input,eventDate},token,fetcher);
   expect(result.status).toBe(400);
  }
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('uses a pinned endpoint and returns partial status as advisory',async()=>{
  const fetcher=vi.fn(async()=>Response.json(envelope));
  const result=await requestTruthWeaverResearch(input,token,fetcher);
  expect(result.status).toBe(200);
  expect(result.body).toMatchObject(envelope);
  expect(result.body).toMatchObject({evidenceReceipt:{researchStatus:'PARTIAL',authorizing:false,complianceVerified:false}});
  expect(fetcher).toHaveBeenCalledWith('https://truthweaver.jussco.company/api/internal/legal-research',expect.objectContaining({redirect:'error',method:'POST'}));
 });
 it('rejects mismatched scope, authority escalation and provider failure',async()=>{
  for(const bad of [{...envelope,project:'other'},{...envelope,mutationAuthorized:true}]){
   expect((await requestTruthWeaverResearch(input,token,async()=>Response.json(bad))).status).toBe(502);
  }
  expect((await requestTruthWeaverResearch(input,token,async()=>new Response('private',{status:503}))).status).toBe(502);
 });
});

describe('provider UTF-8 decoding',()=>{
 it('fails closed on malformed UTF-8 without an evidence receipt',async()=>{
  const malformed=Uint8Array.from([0x7b,0x22,0xc3,0x28,0x22,0x7d]);
  const result=await requestTruthWeaverResearch(input,token,async()=>new Response(malformed,{status:200}));
  expect(result.status).toBe(502);
  expect(result.body).toMatchObject({error:'truthweaver_unavailable',mutationAuthorized:false});
 });
});

describe('minimized legal evidence receipt',()=>{
 it('emits only bounded non-authorizing metadata from the returned continuity marker',async()=>{
  const now=new Date().toISOString();
  const marker={schema:'truth-weaver.continuity.v1',fingerprint:'a'.repeat(64),authority:'EVIDENCE_ONLY',authorizing:false,freshness:'FRESH',createdAt:now,predecessor:null,staleReason:null};
  const source={...envelope,research:{...envelope.research,researchStatus:'VERIFIED_SOURCES',continuity:marker,generatedAt:now,findings:['private-marker']}};
  const result=await requestTruthWeaverResearch(input,token,async()=>Response.json(source));
  expect(result.status).toBe(200);
  expect(result.body).toMatchObject({evidenceReceipt:{schema:'juss/legal-evidence-receipt@v1',project:'example',source:'truth-weaver',researchStatus:'VERIFIED_SOURCES',fingerprint:'a'.repeat(64),freshness:'FRESH',observedAt:now,authorizing:false,complianceVerified:false}});
  expect(JSON.stringify((result.body as {evidenceReceipt:unknown}).evidenceReceipt)).not.toContain('private-marker');
 });
 it('does not mint a receipt without a valid non-authorizing marker',async()=>{
  const source={...envelope,research:{...envelope.research,continuity:{fingerprint:'a'.repeat(64),authorizing:true}}};
  expect((await requestTruthWeaverResearch(input,token,async()=>Response.json(source))).status).toBe(502);
 });
});
