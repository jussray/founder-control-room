import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const REQUIRED = Object.freeze(['base-preflight','typecheck','lint','test','e2e','python-tests','rls-contract','test-discovery','documentation-truth','cloudflare-bridge-authority','migration-lint']);
const SHA = /^[a-f0-9]{40}$/;
const ID = /^[1-9][0-9]{0,19}$/;
const validHead = v => typeof v === 'string' && SHA.test(v) && v !== '0'.repeat(40);
const validId = v => typeof v === 'string' && ID.test(v);
const RESULTS = new Set(['success','failure','cancelled','skipped','timed_out','neutral','unknown']);

export function assess(input = {}) {
  const {head,actualHead,runId,attempt,jobs} = input ?? {};
  const identity = validHead(head) && validHead(actualHead) && head === actualHead && validId(runId) && validId(attempt);
  const shape = jobs !== null && typeof jobs === 'object' && !Array.isArray(jobs);
  const unexpected = shape && Object.keys(jobs).some(id => !REQUIRED.includes(id));
  const records = REQUIRED.map(id => {
    const present = shape && Object.hasOwn(jobs,id);
    const raw = present ? jobs[id]?.result : undefined;
    return {id,result:present ? (RESULTS.has(raw) ? raw : 'unknown') : 'missing'};
  });
  const reasons = [];
  if (!identity) reasons.push('INVALID_OR_STALE_RUN_IDENTITY');
  if (!shape || unexpected) reasons.push('JOB_CONTRACT_DRIFT');
  if (records.some(r=>r.result!=='success')) reasons.push('REQUIRED_JOB_NOT_SUCCESSFUL');
  return {schema:'fcr/fastlane-ci-receipt@1',state:reasons.length?'BLOCKED':'PASS',head:validHead(head)?head:null,actualHead:validHead(actualHead)?actualHead:null,runId:validId(runId)?runId:null,attempt:validId(attempt)?attempt:null,jobs:records,reasons,externalExecution:false,deploymentVerified:false};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let jobs=null,actualHead=null;
  try { jobs=JSON.parse(process.env.FCR_REQUIRED_JOB_RESULTS ?? 'null'); } catch {}
  try { actualHead=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(); } catch {}
  const receipt=assess({head:process.env.EXPECTED_HEAD_SHA,actualHead,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT,jobs});
  mkdirSync('artifacts',{recursive:true});
  writeFileSync('artifacts/fastlane-ci-receipt.json',JSON.stringify(receipt,null,2)+'\n');
  console.log(`Fastlane CI receipt: ${receipt.state}`);
  if(receipt.state!=='PASS') process.exitCode=1;
}
