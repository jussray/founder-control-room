import test from 'node:test';
import assert from 'node:assert/strict';
import {enrichHistoricalFailures} from './enrich-workflow-history.mjs';
async function regressionCases(enrich,test,eq){
 const head="a".repeat(40),repo="jussray/example";
 function f(mode="ok"){
  const row={sha:head,id:7,attempt:1,name:"CI",status:"completed",conclusion:"failure"};
  let reads=0,observed=0;
  const receipt={contract:"juss/ci-history-observation@v1",head,coverage:mode==="baseIncomplete"?"INCOMPLETE":"OBSERVED_SCOPE_ONLY",commits:[{sha:head}],historicalNonSuccess:mode==="none"?[]:mode==="conflict"?[row,{...row,name:"other"}]:mode==="foreign"?[{...row,sha:"b".repeat(40)}]:mode==="limit"?[row,{...row,id:8}]:[row]};
  const read=async path=>{if(path.endsWith("/pulls/1")){reads++;return {head:{sha:mode==="move"&&reads>1?"b".repeat(40):head}};}return {};};
  const observe=async({repository,runId,read})=>{observed++;if(mode==="escape")await read("/repos/other/repo/actions/runs/7");return {repository,runId,latest:{headSha:head,name:"CI"},complete:mode!=="partial",attempts:[{attempt:1,conclusion:mode==="wrong"?"success":"failure"}],recoveries:[{failedAttempt:1,successfulAttempt:2}]};};
  return {args:{receipt,repository:repo,pr:1,read,observe,maxRuns:mode==="limit"?1:8},observed:()=>observed};
 }
 await test("retains exact job evidence without release authority",async()=>{const x=f(),r=await enrich(x.args);eq(r.coverage,"OBSERVED_SCOPE_ONLY");eq(r.observations.length,1);eq(r.authority.issueClosure,false);eq(x.args.receipt.historicalNonSuccess.length,1);});
 await test("no failures means no extra run queries",async()=>{const x=f("none"),r=await enrich(x.args);eq(r.coverage,"NOT_NEEDED");eq(x.observed(),0);});
 for(const mode of ["conflict","foreign","wrong","escape"])await test("rejects "+mode,async()=>{const r=await enrich(f(mode).args);eq(r.coverage,"INCOMPLETE");eq(r.observations.length,0);});
 await test("retains partial observation",async()=>{const r=await enrich(f("partial").args);eq(r.coverage,"INCOMPLETE");eq(r.observations.length,1);});
 await test("head movement removes recovery candidates",async()=>{const r=await enrich(f("move").args);eq(r.coverage,"INCOMPLETE");eq(r.observations[0].recoveries.length,0);});
 await test("bounded run budget",async()=>{const x=f("limit"),r=await enrich(x.args);eq(r.coverage,"INCOMPLETE");eq(x.observed(),1);});
 await test("base incomplete cannot become complete",async()=>{const r=await enrich(f("baseIncomplete").args);eq(r.coverage,"INCOMPLETE");});
 for(const mode of ["baseIncomplete","partial","limit"])await test("incomplete "+mode+" preserves history but withholds recovery candidates",async()=>{const r=await enrich(f(mode).args);eq(r.coverage,"INCOMPLETE");eq(r.observations.length,1);eq(r.observations[0].attempts.length,1);eq(r.observations[0].recoveries.length,0);});
 for(const row of [null,{conclusion:"invented"},{conclusion:"neutral"}])await test("malformed non-success row holds evidence "+JSON.stringify(row),async()=>{const x=f("none");x.args.receipt.historicalNonSuccess=[row];const r=await enrich(x.args);eq(r.coverage,"INCOMPLETE");eq(r.observations.length,0);});
 await test("valid neutral and skipped rows do not require failure queries",async()=>{const x=f("none");x.args.receipt.historicalNonSuccess=["neutral","skipped"].map((conclusion,i)=>({sha:head,id:7+i,attempt:1,name:"CI",status:"completed",conclusion}));const r=await enrich(x.args);eq(r.coverage,"NOT_NEEDED");eq(x.observed(),0);});
 await test("null commit row is held rather than thrown",async()=>{const x=f();x.args.receipt.commits.push(null);const r=await enrich(x.args);eq(r.coverage,"INCOMPLETE");eq(r.held.includes("INVALID_COMMIT_SCOPE"),true);});
 await test("conflicting neutral and failed conclusions cannot yield a recovery candidate",async()=>{const x=f();x.args.receipt.historicalNonSuccess.push({...x.args.receipt.historicalNonSuccess[0],conclusion:"neutral"});const r=await enrich(x.args);eq(r.coverage,"INCOMPLETE");eq(r.observations.length,0);});
 await test("attempt read boundary accepts exact numeric attempt and job pages",async()=>{const x=f();const original=x.args.observe;x.args.observe=async args=>{const p="/repos/"+repo+"/actions/runs/7";await args.read(p);await args.read(p+"/attempts/1");await args.read(p+"/attempts/1/jobs?per_page=100");await args.read(p+"/attempts/1/jobs?per_page=100&page=2");return original(args);};const r=await enrich(x.args);eq(r.coverage,"OBSERVED_SCOPE_ONLY");});
 for(const suffix of ["unknown","0","1/extra","1/jobs?per_page=100&page=0","1/jobs?per_page=100&page=6"])await test("rejects noncanonical attempt read "+suffix,async()=>{const x=f();const original=x.args.observe;let forwarded=false;const baseRead=x.args.read;x.args.read=async path=>{if(path.includes("/attempts/"))forwarded=true;return baseRead(path);};x.args.observe=async args=>{await args.read("/repos/"+repo+"/actions/runs/7/attempts/"+suffix);return original(args);};const r=await enrich(x.args);eq(r.coverage,"INCOMPLETE");eq(forwarded,false);eq(r.observations.length,0);});

}
await regressionCases(enrichHistoricalFailures,test,assert.equal);
