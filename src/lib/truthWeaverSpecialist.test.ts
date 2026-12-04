import { describe, expect, it, vi } from 'vitest';
import { requestTruthWeaverResearch } from './truthWeaverSpecialist.js';
const token='a'.repeat(48);
const input={project:'example',question:'What rules apply?',place:'Pennsylvania',shareWithModel:true};
const envelope={schema:'juss/truthweaver-research-response@v1',project:'example',authority:'advisory-only',mutationAuthorized:false,research:{researchStatus:'PARTIAL',authority:{status:'NON-AUTHORIZING'}}};
describe('TruthWeaver specialist client',()=>{
 it('does not send data without explicit consent or configured credential',async()=>{
  const fetcher=vi.fn();
  expect((await requestTruthWeaverResearch({...input,shareWithModel:false},token,fetcher)).status).toBe(400);
  expect((await requestTruthWeaverResearch(input,undefined,fetcher)).status).toBe(503);
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('uses a pinned endpoint and returns partial status as advisory',async()=>{
  const fetcher=vi.fn(async()=>Response.json(envelope));
  const result=await requestTruthWeaverResearch(input,token,fetcher);
  expect(result.status).toBe(200);
  expect(result.body).toEqual(envelope);
  expect(fetcher).toHaveBeenCalledWith('https://truthweaver.jussco.company/api/internal/legal-research',expect.objectContaining({redirect:'error',method:'POST'}));
 });
 it('rejects mismatched scope, authority escalation and provider failure',async()=>{
  for(const bad of [{...envelope,project:'other'},{...envelope,mutationAuthorized:true}]){
   expect((await requestTruthWeaverResearch(input,token,async()=>Response.json(bad))).status).toBe(502);
  }
  expect((await requestTruthWeaverResearch(input,token,async()=>new Response('private',{status:503}))).status).toBe(502);
 });
});
