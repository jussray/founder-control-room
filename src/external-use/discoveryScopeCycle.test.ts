import { beforeEach, describe, expect, it, vi } from "vitest";
import type { McpHub } from "../mcp/hub.js";

const fixture = vi.hoisted(() => ({
  lookup: vi.fn(),
  projects: ["eligible","unregistered","mismatched","private","unknown","restricted"].map(slug=>({
    slug, name:slug, repository:"jussray/"+slug, status:"active"
  })),
  inspect: vi.fn(),
}));
vi.mock("../config/portfolio.js",()=>({ PORTFOLIO_PROJECTS:fixture.projects }));
vi.mock("../mcp/hub.js",()=>({McpHub:class { constructor(){throw Error("Use injected provider fixture");} }}));
vi.mock("../lib/supabaseClient.js",()=>({supabase:{from:(table:string)=>{
  if(table!=="projects")throw Error("Unexpected fixture storage read");
  return {select:()=>({eq:(_key:string,slug:string)=>({maybeSingle:()=>fixture.lookup(slug)})})};
}}}));
vi.mock("./publicRepository.js",()=>({inspectPublicRepository:fixture.inspect, restrictedPublicDiscoveryTarget:(repo:string)=>repo==="jussray/restricted",
  publicDiscoveryExclusion:(v:{reason?:string})=>["restricted","not-public"].includes(v.reason??"")?v.reason:undefined
}));
vi.mock("../worker/buildIdentity.js",()=>({BUILD_GIT_SHA:"a".repeat(40)}));
import { runExternalUseDiscoveryCycle } from "./service.js";

const exactRow=(slug:string)=>({id:"id-"+slug,slug,repo_identifier:"jussray/"+slug,status:"active",repo_provider:"github"});
function hubFixture(resultOverride?: unknown, useOverride=false, wrap?:(result:unknown, req:{serverId:string;toolName:string})=>unknown) {
  const discover=vi.fn(async(server:string)=>({tools:(server==="github"?["list_forks","search_code","search_repositories"]:["web_search_exa"]).map(name=>({name,inputSchema:{properties:{}}}))}));
  const invoke=vi.fn(async(req:{serverId:string;toolName:string})=>{
    const result=useOverride?resultOverride:
      req.serverId==="exa"?{results:[]}:req.toolName==="list_forks"?{items:[]}:{items:[],total_count:0,incomplete_results:false};
    return {result:wrap?wrap(result,req):result};
  });
  return {discover,invoke,hub:{discoverCapabilities:discover,invoke} as unknown as McpHub};
}
beforeEach(()=>{
  fixture.lookup.mockReset();
  fixture.inspect.mockReset();
  fixture.inspect.mockImplementation(async(repo:string)=>{
    if(repo==="jussray/private")return {status:"unverified",reason:"not-public"};
    if(repo==="jussray/unknown")return {status:"unverified",reason:"rate-limited"};
    if(repo==="jussray/restricted")return {status:"unverified",reason:"restricted"};
    return {status:"public"};
  });
  fixture.lookup.mockImplementation(async(slug:string)=>({data:slug==="unregistered"?null:
    slug==="mismatched"?{...exactRow(slug),repo_identifier:"jussray/other"}:exactRow(slug),error:null}));
});
describe("real scanner scope orchestration (injected provider/storage fixtures)",()=>{
  it("withholds all unregistered, mismatched, non-public, restricted and uncertain targets",async()=>{
    const f=hubFixture();
    const result=await runExternalUseDiscoveryCycle(f.hub);
    expect(f.discover.mock.calls).toEqual([["github","eligible"],["exa","eligible"]]);
    expect(f.invoke.mock.calls).toHaveLength(4);
    expect(fixture.lookup.mock.calls.map(([slug])=>slug)).toEqual(["eligible","eligible","eligible","eligible","unregistered","mismatched","private","unknown"]);
    expect(result.scanCoverage).toMatchObject({configured:6,eligible:1,excluded:2,restricted:1,nonPublic:1,
      unresolved:3,registrationUnverified:2,visibilityUnverified:1,completed:1});
    expect(result.warnings).toContain("project_registration_unverified:unregistered");
    expect(fixture.inspect.mock.calls.map(([repo])=>repo)).toEqual(["jussray/eligible","jussray/private","jussray/unknown"]);
    expect(result.warnings).toContain("project_incomplete:unknown");
  });
  it.each([null,{notice:"provider unavailable",message:"temporary issue"},{items:[]}, {results:[]}, {items:[null],total_count:1,incomplete_results:false}])(
    "does not produce a completed scope for ambiguous or wrong all-tool envelope %j",async(result)=>{
      const f=hubFixture(result,true);
      const scan=await runExternalUseDiscoveryCycle(f.hub);
      expect(scan.scanCoverage).toMatchObject({eligible:1,completed:0,registryPersistenceAtomic:false});
      expect(scan.warnings.some(w=>w.includes("_mcp_result_unverified:"))).toBe(true);
      expect(scan.warnings).toContain("project_incomplete:eligible");
    });
  it.each([
    (result:unknown)=>({result,total_count:17}),
    (result:unknown)=>({result,next_cursor:123}),
    (result:unknown)=>({result,total_count:-1}),
    (result:unknown)=>({result,totalCount:17}),
    (result:unknown)=>({result,has_more:true}),
    (result:unknown)=>({result,next_cursor:"continuation"}),
    (result:unknown)=>({content:[{type:"text",text:JSON.stringify(result),next_cursor:123}]}),
    (result:unknown)=>({structuredContent:{data:{result,total_count:17}}}),
    (result:unknown)=>({result,pagination:{next_cursor:"unrecognized-continuation"}}),
    (result:unknown)=>({type:"error",result}),
    (result:unknown)=>({type:"error",text:JSON.stringify(result)}),
    (result:unknown)=>({type:123,result}),
    (result:unknown)=>({status:["ok"],result}),
    (result:unknown)=>({type:"text",result}),
    (result:unknown)=>({type:"text",text:JSON.stringify(result),data:result}),
  ])("rejects ambiguous or continuing metadata wrapped around each individually valid tool result",async(wrap)=>{
    const f=hubFixture(undefined,false,wrap);
    const scan=await runExternalUseDiscoveryCycle(f.hub);
    expect(f.invoke.mock.calls).toHaveLength(4);
    expect(scan.scanCoverage).toMatchObject({eligible:1,completed:0});
    expect(scan.warnings.some(w=>w.includes("_mcp_result_unverified:"))).toBe(true);
    expect(scan.warnings).toContain("project_incomplete:eligible");
  });
  const conflictingCodeResult = {items:[{html_url:"https://github.com/jussray/eligible/blob/main/file.ts",repository:{full_name:"jussray/eligible"}}],total_count:1,incomplete_results:false};
  it.each([
    (empty:unknown)=>({structuredContent:empty,result:conflictingCodeResult}),
    (empty:unknown)=>({content:[{type:"text",text:JSON.stringify(empty)},{type:"text",text:JSON.stringify(conflictingCodeResult)}]}),
    (empty:unknown)=>({structuredContent:empty,result:empty}),
    (empty:unknown)=>({result:{structuredContent:empty,data:empty}}),
    (empty:unknown)=>({result:{content:[{type:"text",text:JSON.stringify(empty)},{type:"text",text:JSON.stringify(empty)}]}}),
    (empty:unknown)=>({result:empty,payload:{items:[],total_count:0,incomplete_results:false}}),
  ])("never certifies a code operation with conflicting, duplicated, or arbitrary parallel payloads",async(wrap)=>{
    const f=hubFixture(undefined,false,(result,req)=>req.toolName==="search_code"?wrap(result):result);
    const scan=await runExternalUseDiscoveryCycle(f.hub);
    expect(f.invoke.mock.calls).toHaveLength(4);
    expect(scan.scanCoverage).toMatchObject({eligible:1,completed:0});
    expect(scan.warnings).toContain("github_mcp_result_unverified:search_code");
    expect(scan.warnings).toContain("project_incomplete:eligible");
  });
  it("preserves affirmative nested structured result with no contradictory metadata",async()=>{
    const f=hubFixture(undefined,false,result=>({result:{structuredContent:result},next_cursor:null,has_more:false}));
    const scan=await runExternalUseDiscoveryCycle(f.hub);
    expect(scan.scanCoverage).toMatchObject({eligible:1,completed:1});
    expect(scan.warnings.some(w=>w.includes("_mcp_result_unverified:"))).toBe(false);
  });
  it("marks truncated search results incomplete while preserving validated result shapes",async()=>{
    const f=hubFixture({items:[],total_count:20,incomplete_results:true},true);
    const scan=await runExternalUseDiscoveryCycle(f.hub);
    expect(scan.scanCoverage?.completed).toBe(0);
    expect(scan.warnings.some(w=>w.includes("_mcp_incomplete_results:"))).toBe(true);
  });
  it("rechecks exact registry after even a zero-result scan and never calls it complete if identity moved",async()=>{
    let eligibleReads=0;
    fixture.lookup.mockImplementation(async(slug:string)=>({data:slug==="eligible"
      ?{...exactRow(slug),id: ++eligibleReads<=2?"id-eligible":"different-id"}
      :null,error:null}));
    const f=hubFixture();
    const result=await runExternalUseDiscoveryCycle(f.hub);
    expect(result.scanCoverage).toMatchObject({eligible:1,completed:0});
    expect(result.warnings).toContain("project_persist_failed:eligible");
    expect(result.warnings).toContain("project_incomplete:eligible");
  });
  it("withholds every external provider call when registration moves during visibility read",async()=>{
    let reads=0;
    fixture.lookup.mockImplementation(async(slug:string)=>({data:slug==="eligible"
      ?{...exactRow(slug),id: ++reads===1?"id-eligible":"changed-during-visibility"}
      :null,error:null}));
    const f=hubFixture();
    const result=await runExternalUseDiscoveryCycle(f.hub);
    expect(f.discover).not.toHaveBeenCalled();
    expect(f.invoke).not.toHaveBeenCalled();
    expect(result.scanCoverage).toMatchObject({eligible:0,completed:0,registryPersistenceAtomic:false});
    expect(result.warnings).toContain("project_registration_unverified:eligible");
  });
  it("marks a known post-observation persistence identity change incomplete, not atomic",async()=>{
    let reads=0;
    fixture.lookup.mockImplementation(async(slug:string)=>({data:slug==="eligible"
      ?{...exactRow(slug),id: ++reads<=3?"id-eligible":"changed-after-check"}
      :null,error:null}));
    const f=hubFixture();
    const result=await runExternalUseDiscoveryCycle(f.hub);
    expect(result.scanCoverage).toMatchObject({eligible:1,completed:0,registryPersistenceAtomic:false});
    expect(result.warnings).toContain("project_persist_failed:eligible");
  });
});
