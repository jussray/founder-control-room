import { describe, expect, it, vi } from 'vitest';
vi.mock('../lib/supabaseClient.js',()=>({supabase:{from:vi.fn()}}));
import { createExternalMcpToolExecutor, externalMcpToolDefinitions, isExternalMcpToolName, type ExternalMcpReceipt, type RecordExternalMcpEvidenceInput } from './externalTools.js';
import { INCIDENT_TRIAGE_SCHEMA, INCIDENT_VALIDATION_RULES } from '../lib/incidentTriage.js';

function manifest(){return {schemaVersion:INCIDENT_TRIAGE_SCHEMA,product:'chief',checks:Object.entries(INCIDENT_VALIDATION_RULES).filter(([,r])=>r.product==='chief').map(([checkId,r])=>({checkId,product:r.product,priority:r.priority,validationRule:{type:r.type,endpoint:'registered:'+checkId,expected:r.expected},failAction:r.failAction,retryLimit:r.retryLimit,dependsOn:[...r.requiredDependencies],description:'Review exact current evidence',evidenceKind:r.evidenceKind,lastRun:null,lastResult:'pending'}))};}
const projectId='chief-ai-machine';const head='a'.repeat(40);
const args={projectId,goal:'Review incident evidence',action:'inspect',expectedHeadSha:head,expectedRegistryHash:'b'.repeat(64),capabilityPlan:{}};
const identity={userId:'fixture-founder',email:'fixture@example.invalid',clientId:'fixture-client',authMode:'oauth' as const};
function setup(){
  const previewSkillRoute=vi.fn(async()=>({executionAllowed:false,status:'blocked'}));
  const recordEvidence=vi.fn(async(input:RecordExternalMcpEvidenceInput):Promise<ExternalMcpReceipt>=>({contract:'founder-control-room/external-mcp-receipt@v1',id:'fixture-receipt',projectSlug:input.projectSlug,toolName:input.toolName,requestHash:'a'.repeat(64),resultHash:'b'.repeat(64),createdAt:new Date().toISOString(),privacy:{cookiesUsed:false,fingerprintsUsed:false,rawArgumentsStored:false,rawResultStored:false}}));
  const exec=createExternalMcpToolExecutor({previewSkillRoute,recordEvidence});
  const call=(extra:Record<string,unknown>,allowedProjects=[projectId])=>exec({name:'fcr_preview_skill_route',arguments:{...args,...extra},allowedProjects:new Set(allowedProjects),identity,requestId:'fixture-request'});
  return {call,previewSkillRoute,recordEvidence};
}
describe('scoped incident triage v2 in existing MCP skill preview',()=>{
  it('keeps existing tool names and dedicated SOL scope untouched',()=>{
    expect(externalMcpToolDefinitions(new Set(['solcontinuity'])).map(x=>x.name)).toEqual(['fcr_get_current_truth']);
    expect(isExternalMcpToolName('fcr_preview_skill_route',new Set(['solcontinuity']))).toBe(false);
  });
  it('respects existing project grant and returns only unknown non-authorizing triage preview',async()=>{
    const t=setup();const r=await t.call({incidentTriageManifest:manifest()});
    expect(r.data).toMatchObject({skillRoute:{executionAllowed:false},incidentTriage:{schemaVersion:INCIDENT_TRIAGE_SCHEMA,product:'chief',headSha:head,manifestSourceVerified:false,executionAllowed:false,retryAuthorized:false,killSwitchAuthorized:false}});
    expect(r.governanceBoundary).toMatchObject({readOrPreviewOnly:true,executionAllowed:false,founderApprovalGranted:false,mutationAuthority:false});
    expect(t.previewSkillRoute).toHaveBeenCalledOnce();
    expect(t.recordEvidence).toHaveBeenCalledOnce();
  });
  it('rejects foreign project scope and injected observed results before invoking skill preview',async()=>{
    const t=setup();
    await expect(t.call({incidentTriageManifest:manifest()},['founder-control-room'])).rejects.toThrow();
    await expect(t.call({incidentTriageManifest:{...manifest(),observations:[{status:'PASS'}]}})).rejects.toThrow();
    await expect(t.call({incidentTriageManifest:{...manifest(),product:'sol'}})).rejects.toThrow();
    expect(t.previewSkillRoute).not.toHaveBeenCalled();
  });
  it('preserves previous result shape when manifest absent',async()=>{
    const t=setup();const r=await t.call({});
    expect(r.data).toEqual({executionAllowed:false,status:'blocked'});
  });
});