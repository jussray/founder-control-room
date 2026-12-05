// Opt-in Gate 0 witness only. No production writes, migrations, or release authority.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const PROTOCOL = '2026-07-28';
const paths = ['e2e/gate0-checkpoint-persistence.mjs', 'e2e/gate0-checkpoint-persistence.test.mjs', 'src/lib/supabaseProjectIdentity.ts', 'src/lib/supabaseClient.ts', 'src/lib/__tests__/supabaseProjectIdentity.test.ts', 'scripts/gate0/preflight.sh', '.env.gate0.example', 'scripts/gate0/ci-local-oauth.mjs', '.github/workflows/gate0-isolated-witness.yml', 'src/config/__tests__/portfolio.sync.test.ts'];
const canonical = (v) => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a,b) => a.localeCompare(b)).map(k => [k, canonical(v[k])])) : v;
const hash = (v) => createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');

export function requireLocalDatabase(url, env, allow) {
  assert.equal(env, 'test', 'Gate 0 requires NODE_ENV=test');
  assert.equal(allow, 'true', 'Gate 0 requires explicit local Supabase opt-in');
  assert.ok(url === 'http://127.0.0.1:54321' || url === 'http://127.0.0.1:54321/', 'Only the local C1 Supabase API is permitted');
  return 'http://127.0.0.1:54321';
}

export function selectGate0Database(env) {
  if (env.FCR_GATE0_MODE === 'C3') {
    assert.equal(env.NODE_ENV, 'test');
    const ref = env.FCR_GATE0_TEST_PROJECT_REF;
    assert.match(ref ?? '', /^[a-z0-9]{20}$/);
    assert.notEqual(ref, 'oojzfmmywbvficgybaxd', 'C3 requires a separate database; production remains authorized for normal runtime');
    const origin = 'https://' + ref + '.supabase.co';
    assert.ok(env.SUPABASE_URL === origin || env.SUPABASE_URL === origin + '/', 'C3 must use the exact selected test project');
    assert.notEqual(env.SUPABASE_ALLOW_LOCAL, 'true', 'C3 and C1 options cannot be mixed');
    return { origin, mode: 'C3' };
  }
  assert.ok(env.FCR_GATE0_MODE === undefined || env.FCR_GATE0_MODE === 'C1', 'Unknown Gate 0 mode');
  assert.equal(env.FCR_GATE0_TEST_PROJECT_REF, undefined, 'C1 cannot use a cloud test ref');
  return { origin: requireLocalDatabase(env.SUPABASE_URL, env.NODE_ENV, env.SUPABASE_ALLOW_LOCAL), mode: 'C1' };
}

export function validateToolReceipt(result, name, projectId, args) {
  assert.equal(result?.governanceBoundary?.executionAllowed,false);
  assert.equal(result?.governanceBoundary?.mutationAuthority,false);
  assert.equal(result?.governanceBoundary?.founderApprovalGranted,false);
  const receipt=result?.receipt;
  assert.equal(receipt?.contract,'founder-control-room/external-mcp-receipt@v1');
  assert.ok(typeof receipt.id==='string' && receipt.id.length>0,'missing receipt identity');
  assert.equal(receipt.projectSlug,projectId);
  assert.equal(receipt.toolName,name);
  assert.match(receipt.requestHash,/^[a-f0-9]{64}$/);
  assert.match(receipt.resultHash,/^[a-f0-9]{64}$/);
  assert.ok(result.data && typeof result.data==='object',name+' missing data');
  assert.equal(receipt.requestHash,hash(args),'request hash mismatch');
  assert.equal(receipt.resultHash,hash(result.data),'result hash mismatch');
  return result.data;
}

export async function prove({ projectId, destinationOperator, input, call, readRows, emit }) {
  const taskId = input.taskId;
  const payload = { projectId, destinationOperator, continuationInput: input };
  const payloadHash = hash(payload);
  const noAuthority = (data) => assert.equal(data.currentEvidenceVerified, false);
  assert.equal((await readRows()).length, 0, 'test task must not preexist');
  emit('save-prepared', { taskId, projectId, payloadHash, status: 'ATTEMPT_PENDING' });
  const first = await call('fcr_save_task_checkpoint', payload);
  noAuthority(first);
  assert.equal(first.executionAuthorityFromHandoff, false);
  assert.equal(first.disposition, 'stored');
  assert.equal(first.taskId, taskId);
  const rows = await readRows();
  assert.equal(rows.length, 1);
  const row = rows[0];
  assert.ok(row.id);
  assert.equal(first.recordId, row.id);
  assert.equal(row.task_id, taskId);
  assert.equal(row.invalidated_at, null);
  assert.match(row.proof_cookie, /^[a-f0-9]{64}$/);
  assert.equal(row.execution_state.fingerprint, row.proof_cookie);
  assert.equal(row.subject_fingerprint, row.execution_state.observation.fingerprint);
  assert.equal(Date.parse(row.checkpoint_observed_at), Date.parse(input.observation.observedAt));
  assert.ok(Number.isFinite(Date.parse(row.checkpoint_observed_at)), 'missing persisted observation timestamp');
  assert.equal(row.execution_state.authorizing, false);
  for (const [k,v] of Object.entries(input)) {
    if (k === 'observation') for (const [field,value] of Object.entries(v)) assert.deepEqual(row.execution_state.observation[field], value);
    else assert.deepEqual(row.execution_state[k], v);
  }
  emit('save', { response: first, row });
  const listed = await call('fcr_list_task_checkpoints', { projectId, limit: 20 });
  noAuthority(listed);
  assert.equal(listed.authorizesExecution, false);
  const matching = listed.items.filter(x => x.taskId === taskId);
  assert.equal(matching.length, 1);
  assert.equal(matching[0].fingerprint, row.proof_cookie);
  emit('list', { taskId, fingerprint: row.proof_cookie, matched: true });
  const got = await call('fcr_get_task_checkpoint', { projectId, taskId });
  noAuthority(got);
  assert.equal(got.executionAuthorityFromHandoff, false);
  assert.equal(got.resumeAllowed, false);
  assert.equal(got.found, true);
  assert.equal(got.continuation.id, row.id);
  assert.deepEqual(canonical(got.continuation.record), canonical(row.execution_state));
  emit('get', { recordId: row.id, recordHash: hash(got.continuation.record) });
  assert.equal(hash(payload), payloadHash, 'resave payload changed');
  emit('resave-prepared', { taskId, projectId, payloadHash, recordId: row.id, status: 'ATTEMPT_PENDING' });
  const second = await call('fcr_save_task_checkpoint', payload);
  noAuthority(second);
  assert.equal(second.executionAuthorityFromHandoff, false);
  assert.equal(second.disposition, 'duplicate');
  assert.equal(second.recordId, row.id);
  const final = await readRows();
  assert.equal(final.length, 1);
  assert.deepEqual(canonical(final[0]), canonical(row));
  emit('resave', { response: second, count: final.length, recordHash: hash(final[0].execution_state), payloadHash });
}

export function verifyWitnessCheckout(expectedMain, git) {
  const sha = /^[0-9a-f]{40}$/;
  assert.match(expectedMain ?? '', sha, 'Explicit reviewed main SHA required');
  assert.match(git('remote', 'get-url', 'origin'), /^(https:\/\/github\.com\/jussray\/founder-control-room(?:\.git)?|git@github\.com:jussray\/founder-control-room\.git)$/);
  const [liveMain, ref] = git('ls-remote', '--exit-code', 'origin', 'refs/heads/main').split(/\s+/);
  assert.equal(ref, 'refs/heads/main');
  assert.equal(liveMain, expectedMain, 'main changed; re-verify');
  const head = git('rev-parse', 'HEAD');
  assert.match(head, sha);
  assert.equal(git('status', '--porcelain', '--untracked-files=no'), '', 'tracked checkout is dirty');
  assert.equal(git('merge-base', expectedMain, head), expectedMain, 'candidate is not based on exact main');
  const changed = git('diff', '--no-renames', '--name-only', expectedMain, head).split('\n');
  assert.ok(changed.every(path => !path || paths.includes(path)), 'non-witness changes since baseline');
  return { baseline: expectedMain, head };
}

async function main() {
  const e = process.env;
  const { origin: db, mode } = selectGate0Database(e);
  assert.equal(e.FCR_GATE0_CONFIRM_ISOLATED, 'true', 'Explicit isolation confirmation required');
  assert.ok(e.SUPABASE_SERVICE_ROLE_KEY && e.SUPABASE_PUBLISHABLE_KEY && e.FCR_GATE0_OAUTH_TOKEN, 'Selected test DB credentials and founder-bound OAuth required');
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] }).trim();
  let checkout;
  try {
    checkout = verifyWitnessCheckout(e.FCR_GATE0_EXPECTED_MAIN_SHA, git);
  } catch {
    console.error('Gate 0 BLOCKED: exact main, checkout ancestry or witness file scope failed');
    process.exitCode = 1;
    return;
  }
  const { baseline, head } = checkout;
  if (mode === 'C1') {
    execFileSync('docker',['ps'], {stdio:'ignore'});
    execFileSync('supabase',['--version'], {stdio:'ignore'});
  }
  assert.equal(e.FCR_REMOTE_MCP_OAUTH_ISSUER, db + '/auth/v1', 'OAuth issuer must match selected database');
  assert.ok(e.FCR_REMOTE_MCP_OAUTH_CLIENT_IDS && e.FCR_REMOTE_MCP_OPERATOR_CLIENT_MAP, 'Explicit approved OAuth client and operator mapping required');
  const projectId = e.FCR_GATE0_PROJECT_SLUG || 'founder-control-room';
  const destinationOperator = e.FCR_GATE0_DESTINATION || 'codex';
  const taskId = 'gate0-' + randomUUID();
  const rest = async (table, params) => {
    const u = new URL('/rest/v1/'+table,db);
    for(const [k,v] of Object.entries(params)) u.searchParams.set(k,v);
    const r = await fetch(u,{redirect:'error',headers:{apikey:e.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+e.SUPABASE_SERVICE_ROLE_KEY,Accept:'application/json'},signal:AbortSignal.timeout(15000)});
    assert.ok(r.ok, 'Selected test DB read failed: '+r.status);
    const result = await r.json(); assert.ok(Array.isArray(result)); return result;
  };
  const projects = await rest('projects',{select:'id,repo_identifier',slug:'eq.'+projectId});
  assert.equal(projects.length,1); assert.equal(projects[0].repo_identifier.toLowerCase(),'jussray/founder-control-room');
  const readRows = () => rest('continuity_records',{select:'id,task_id,proof_cookie,subject_fingerprint,checkpoint_observed_at,execution_state,invalidated_at',project_id:'eq.'+projects[0].id,task_id:'eq.'+taskId});
  const now = Date.now();
  const input = { sourceMode:'chat',taskId,intentRef:'fcr:intents/gate0-persistence',contextRefs:['github:commit-readback'],completedSteps:[],remainingStepIds:['verify'],nextActionRef:'fcr:actions/verify',pendingDecisionRefs:[],observation:{source:'chatgpt',projectSlug:projectId,repositoryFullName:'jussray/founder-control-room',targetBranch:'main',targetSha:baseline,prNumber:null,baseSha:null,headSha:null,scopeFingerprint:null,proofFingerprint:null,reviewFingerprint:null,providerFingerprint:null,runtimeFingerprint:null,authorityFingerprint:null,evidenceRefs:['github:commit-readback'],observedAt:new Date(now).toISOString(),expiresAt:new Date(now+3600000).toISOString(),predecessorFingerprint:null} };
  const dir = mkdtempSync(join(tmpdir(),'fcr-gate0-'));
  const emit = (step, proof) => writeFileSync(join(dir,step+'.json'),JSON.stringify({step,taskId,head,baseline,mode,databaseOrigin:db,proof},null,2),{mode:0o600,flag:'wx',flush:true});
  const { createServer } = await import('../src/http/server.ts');
  const app = createServer();
  const server = await new Promise((resolve,reject)=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));s.once('error',reject);});
  let id=0;
  const call = async (name,args) => {
    const requestId=++id;
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+e.FCR_GATE0_OAUTH_TOKEN,'Content-Type':'application/json',Accept:'application/json, text/event-stream','Mcp-Protocol-Version':PROTOCOL,'Mcp-Method':'tools/call','Mcp-Name':name},body:JSON.stringify({jsonrpc:'2.0',id:requestId,method:'tools/call',params:{name,arguments:args,_meta:{'io.modelcontextprotocol/protocolVersion':PROTOCOL,'io.modelcontextprotocol/clientCapabilities':{}}}}),signal:AbortSignal.timeout(15000)});
    assert.equal(r.status,200,name+' HTTP status');
    const rpc=await r.json(); assert.equal(rpc.id,requestId); assert.ok(!rpc.error && !rpc.result?.isError,name+' MCP failure');
    const result=rpc.result?.structuredContent;
    const data=validateToolReceipt(result,name,projectId,args);
    emit('rpc-'+requestId,{name,localRequestHash:hash(args),localDataHash:hash(data),receipt:result.receipt,governanceBoundary:result.governanceBoundary});
    return data;
  };
  try { await prove({projectId,destinationOperator,input,call,readRows,emit}); emit('summary',{status:'PASS',scope:mode+' isolated checkpoint persistence only',productionVerified:false}); console.log('Gate 0 '+mode+' PASS; receipts: '+dir); }
  catch { process.exitCode=1;
    try { emit('failure',{status:'FAILED_OR_AMBIGUOUS',requiresReadback:true,productionVerified:false}); } catch { /* preserve existing receipts */ }
    console.error('Gate 0 FAILED; preserve partial receipts at '+dir+'; do not blindly retry'); }
  finally { server.closeAllConnections(); await new Promise(resolve=>server.close(resolve)); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(()=>{console.error('Gate 0 BLOCKED: preflight, configuration or isolation failure; no verified persistence');process.exitCode=1;});
