import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildPlan,collectPlan} from './plan-defensive-os-ruleset.mjs';
const fixture={
  "repository": "jussray/aegis",
  "expectedMain": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "expectedHead": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "main": {
    "commit": {
      "sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    },
    "protected": false
  },
  "pr": {
    "state": "open",
    "draft": false,
    "base": {
      "ref": "main",
      "sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "repo": {
        "full_name": "jussray/aegis"
      }
    },
    "head": {
      "sha": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      "repo": {
        "full_name": "jussray/aegis"
      }
    }
  },
  "rulesets": [],
  "contexts": [
    "verify"
  ],
  "reviewerConfirmed": true,
  "checks": {
    "total_count": 1,
    "check_runs": [
      {
        "name": "verify",
        "head_sha": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        "status": "completed",
        "conclusion": "success",
        "app": {
          "id": 123,
          "slug": "github-actions"
        }
      }
    ]
  }
};
test("valid",()=>{const input=(x=>x)(structuredClone(fixture));const p=buildPlan(input);assert.equal(p.applied,false);assert.equal(p.providerMutationAuthority,false);assert.deepEqual(p.payload.bypass_actors,[]);assert.equal(p.payload.rules[2].parameters.required_approving_review_count,1);assert.deepEqual(p.payload.rules[3].parameters.required_status_checks,[{context:'verify',integration_id:123}]);});
test("foreign repo",()=>{const input=(x=>({...x,repository:"other/repo"}))(structuredClone(fixture));assert.throws(()=>buildPlan(input),/PROTECTION_PLAN_BLOCKED/);});
test("stale main",()=>{const input=(x=>({...x,expectedMain:x.expectedHead}))(structuredClone(fixture));assert.throws(()=>buildPlan(input),/PROTECTION_PLAN_BLOCKED/);});
test("existing ruleset",()=>{const input=(x=>({...x,rulesets:[{}]}))(structuredClone(fixture));assert.throws(()=>buildPlan(input),/PROTECTION_PLAN_BLOCKED/);});
test("no reviewer",()=>{const input=(x=>({...x,reviewerConfirmed:false}))(structuredClone(fixture));assert.throws(()=>buildPlan(input),/PROTECTION_PLAN_BLOCKED/);});
test("skipped check",()=>{const input=(x=>({...x,checks:{total_count:1,check_runs:[{...x.checks.check_runs[0],conclusion:"skipped"}]}}))(structuredClone(fixture));assert.throws(()=>buildPlan(input),/PROTECTION_PLAN_BLOCKED/);});
test("truncated checks",()=>{const input=(x=>({...x,checks:{...x.checks,total_count:2}}))(structuredClone(fixture));assert.throws(()=>buildPlan(input),/PROTECTION_PLAN_BLOCKED/);});
test("foreign producer",()=>{const input=(x=>({...x,checks:{total_count:1,check_runs:[{...x.checks.check_runs[0],app:{id:9,slug:"other"}}]}}))(structuredClone(fixture));assert.throws(()=>buildPlan(input),/PROTECTION_PLAN_BLOCKED/);});
test("fork PR",()=>{const input=(x=>({...x,pr:{...x.pr,head:{...x.pr.head,repo:{full_name:"other/repo"}}}}))(structuredClone(fixture));assert.throws(()=>buildPlan(input),/PROTECTION_PLAN_BLOCKED/);});
test("already protected",()=>{const input=(x=>({...x,main:{...x.main,protected:true}}))(structuredClone(fixture));assert.throws(()=>buildPlan(input),/PROTECTION_PLAN_BLOCKED/);});
test("duplicate context",()=>{const input=(x=>({...x,contexts:["verify","verify"]}))(structuredClone(fixture));assert.throws(()=>buildPlan(input),/PROTECTION_PLAN_BLOCKED/);});
test("GET only and stale provider state rejected",async()=>{let round=0;const request=async(url,opts)=>{assert.equal(opts.method,"GET");let value;if(url.endsWith("/branches/main")){round++;value=round===2?{...fixture.main,commit:{sha:"c".repeat(40)}}:fixture.main;}else if(url.includes("/pulls/"))value=fixture.pr;else if(url.includes("/rulesets?"))value=fixture.rulesets;else if(url.includes("/check-runs?"))value=fixture.checks;else throw Error("unexpected URL");return {ok:true,headers:{get:()=>null},json:async()=>structuredClone(value)}};await assert.rejects(collectPlan({...fixture,prNumber:1,token:"synthetic",request}),/main changed/);});
