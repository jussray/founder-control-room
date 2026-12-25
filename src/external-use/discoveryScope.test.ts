import { describe, expect, it } from "vitest";
import { buildDiscoveryScopeReceipt, classifyDiscoveryReceipt, registeredDiscoveryId } from "./discoveryScope.js";

const sha = "a".repeat(40), other = "b".repeat(40);
const observedAt = "2026-12-25T09:00:00Z", completed_at = "2026-12-25T09:01:00Z";
const now = Date.parse("2026-12-25T09:10:00Z");
const scope = buildDiscoveryScopeReceipt({ sourceSha:sha, observedAt, configured:10, eligible:7,
  excluded:2, restricted:1,nonPublic:1, unresolved:1, visibilityUnverified:0,registrationUnverified:1,completed:0,registryPersistenceAtomic:false });
const project = {slug:"example",name:"Fixture", repository:"jussray/Example"};
const row = {id:"fixture-id",slug:"example", repo_identifier:"jussray/example", status:"active",repo_provider:"github"};
describe("exact registration and read-only discovery scope", () => {
  it("requires an exact active registered provider identity, not repo name alone", () => {
    expect(registeredDiscoveryId(project,row)).toBe("fixture-id");
    for (const bad of [null,{...row,slug:"other"},{...row,repo_identifier:"jussray/unrelated"},
      {...row,status:"paused"},{...row,repo_provider:"none"},{...row,id:null}]) {
      expect(registeredDiscoveryId(project,bad)).toBeNull();
    }
  });
  it("rejects malformed or impossible denominator arithmetic",()=>{
    for (const bad of [{...scope,configured:11},{...scope,completed:8},{...scope,excluded:1},
      {...scope,registrationUnverified:0},{...scope,observedAt:"unknown"}]) {
      expect(()=>buildDiscoveryScopeReceipt(bad)).toThrow("external_use_scope_inconsistent");
    }
  });
  it("never converts old or suppressed incomplete zero to complete usage",()=>{
    expect(classifyDiscoveryReceipt({status:"suppressed",completed_at},sha,now).state).toBe("unverified");
    expect(classifyDiscoveryReceipt({status:"suppressed",completed_at,scan_coverage:scope},sha,now)).toMatchObject({
      state:"incomplete",deliveryState:"suppressed",scope,portfolioComplete:false,licensesVerified:false});
  });
  it("distinguishes source mismatch, freshness and absent data", () => {
    const r={status:"sent",completed_at,scan_coverage:scope};
    expect(classifyDiscoveryReceipt(r,other,now).state).toBe("unverified");
    expect(classifyDiscoveryReceipt(r,null,now).state).toBe("unverified");
    expect(classifyDiscoveryReceipt(r,sha,now+3*3600_000).state).toBe("stale");
    expect(classifyDiscoveryReceipt(r,sha,Date.parse("2026-12-25T08:59:00Z")).state).toBe("unverified");
    expect(classifyDiscoveryReceipt(null,sha,now).state).toBe("unavailable");
  });
  it("keeps completed scan separate from failed or suppressed email and whole portfolio",()=>{
    const complete={...scope,unresolved:0,registrationUnverified:0,configured:9,completed:7};
    for(const status of ["failed","suppressed","sent"]) expect(classifyDiscoveryReceipt({status,completed_at,scan_coverage:complete,warnings:["project_discovery_excluded:fixture:restricted"],source_counts:{list_forks:0,search_code:0,search_repositories:0,web_search_exa:0}},sha,now))
      .toMatchObject({state:"configured_public_scope_complete", deliveryState:status,portfolioComplete:false,licensesVerified:false});
    expect(classifyDiscoveryReceipt({status:"running",completed_at:null},sha,now).state).toBe("running");
    expect(classifyDiscoveryReceipt({status:"sent",completed_at,scan_coverage:complete,warnings:["github_mcp_unavailable:fixture"],source_counts:{list_forks:0}},sha,now).state).toBe("incomplete");
    expect(classifyDiscoveryReceipt({status:"sent",completed_at,scan_coverage:complete,warnings:[],source_counts:{}},sha,now).state).toBe("incomplete");
    expect(classifyDiscoveryReceipt({status:"sent",completed_at,scan_coverage:{...complete,secret:"fixture-only"}},sha,now).scope).toBeNull();
    const allExcluded={...complete,configured:2,eligible:0,completed:0};
    expect(classifyDiscoveryReceipt({status:"sent",completed_at,scan_coverage:allExcluded},sha,now).state).toBe("incomplete");
  });
});
