import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../lib/supabaseClient.js', () => ({supabase:{from:vi.fn(),rpc:vi.fn()}}));
import { createExternalMcpToolExecutor, externalMcpToolDefinitions, isExternalMcpToolName, type ExternalMcpReceipt, type RecordExternalMcpEvidenceInput, type ExternalMcpIdentity } from './externalTools.js';
import { awarenessReadAuthorized } from '../awareness/remote-read.js';
const PROJECT='founder-control-room', allowedProjects=new Set([PROJECT]);
const identity: ExternalMcpIdentity={userId:'synthetic-founder',email:'founder@example.invalid',clientId:'client-a',authMode:'oauth'};
const publicKey=generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'}).toString();
const env={FCR_AWARENESS_READ_ENABLED:'true',FCR_AWARENESS_READ_ENVIRONMENT:'awareness-test',FCR_AWARENESS_LEDGER_KEY_ID:'ledger-key',FCR_AWARENESS_LEDGER_PUBLIC_KEY:publicKey,FCR_AWARENESS_READ_CLIENT_IDS:'client-a,client-b'};
const args={projectId:PROJECT,since:'0',through:'3',limit:100};
function setup(settings=env) {
  const readAwarenessEvents=vi.fn(async(_input: {since:string;through:string;limit:number})=>({authorizesExecution:false,windowSha256:'a'.repeat(64)}));
  const recordEvidence=vi.fn(async(input: RecordExternalMcpEvidenceInput):Promise<ExternalMcpReceipt>=>({
    contract:'founder-control-room/external-mcp-receipt@v1',id:'synthetic-receipt',
    projectSlug:input.projectSlug,toolName:input.toolName,requestHash:'a'.repeat(64),resultHash:'b'.repeat(64),
    createdAt:new Date().toISOString(),privacy:{cookiesUsed:false,fingerprintsUsed:false,rawArgumentsStored:false,rawResultStored:false},
  }));
  const execute=createExternalMcpToolExecutor({env:settings,readAwarenessEvents,recordEvidence});
  const call=(overrides: Partial<Parameters<typeof execute>[0]>={})=>execute({name:'fcr_events',arguments:args,allowedProjects,identity,requestId:'1',...overrides});
  return {call,readAwarenessEvents,recordEvidence};
}
describe('opt-in signed awareness MCP read',()=>{
  it('does not change the default 11-tool catalog',()=>{
    expect(externalMcpToolDefinitions()).toHaveLength(11);
    expect(isExternalMcpToolName('fcr_events',allowedProjects)).toBe(false);
    expect(externalMcpToolDefinitions(allowedProjects,true).find(x=>x.name==='fcr_events')).toMatchObject({annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}});
    expect(isExternalMcpToolName('fcr_events',new Set(['truth-compass']),true)).toBe(false);
  });
  it('requires explicit configured OAuth clients and a valid pinned public key',()=>{
    expect(awarenessReadAuthorized(env,identity,allowedProjects)).toBe(true);
    expect(awarenessReadAuthorized(env,{...identity,clientId:'client-b'},allowedProjects)).toBe(true);
    expect(awarenessReadAuthorized(env,{...identity,clientId:'unknown'},allowedProjects)).toBe(false);
    expect(awarenessReadAuthorized(env,{...identity,authMode:'static'},allowedProjects)).toBe(false);
    expect(awarenessReadAuthorized({...env,FCR_AWARENESS_LEDGER_PUBLIC_KEY:'bad'},identity,allowedProjects)).toBe(false);
    expect(awarenessReadAuthorized({...env,FCR_AWARENESS_READ_ENABLED:'false'},identity,allowedProjects)).toBe(false);
  });
  it('returns a scoped read and records existing MCP evidence without execution authority',async()=>{
    const x=setup(); const r=await x.call();
    expect(x.readAwarenessEvents).toHaveBeenCalledWith({since:'0',through:'3',limit:100});
    expect(x.recordEvidence).toHaveBeenCalledWith(expect.objectContaining({toolName:'fcr_events',projectSlug:PROJECT,risk:'read'}));
    expect(r.governanceBoundary).toMatchObject({executionAllowed:false,mutationAuthority:false,founderApprovalGranted:false});
  });
  it('rejects disabled, static, unlisted, cross-project and malformed requests before read',async()=>{
    const off=setup({...env,FCR_AWARENESS_READ_ENABLED:'false'});
    await expect(off.call()).rejects.toThrow();
    expect(off.readAwarenessEvents).not.toHaveBeenCalled();
    const x=setup();
    const cases: Partial<Parameters<ReturnType<typeof createExternalMcpToolExecutor>>[0]>[] = [
      {identity:{...identity,authMode:'static'}}, {identity:{...identity,clientId:'other'}},
      {allowedProjects:new Set(['chief-ai-machine'])}, {arguments:{...args,projectId:'chief-ai-machine'}},
      {arguments:{...args,environment:'production'}}, {arguments:{...args,through:'0'}}, {arguments:{...args,limit:101}},
    ];
    for(const overrides of cases) await expect(x.call(overrides)).rejects.toThrow();
    expect(x.readAwarenessEvents).not.toHaveBeenCalled();
    expect(x.recordEvidence).not.toHaveBeenCalled();
  });
});
