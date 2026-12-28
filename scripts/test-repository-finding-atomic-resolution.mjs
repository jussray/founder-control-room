// Dedicated in-memory PostgreSQL/WASM regression. No live connection,
// credentials, environment project selection, or production migration apply.
// Run with Node and an isolated @electric-sql/pglite@0.6.4 module path:
// PGLITE_MODULE=file:///isolated/node_modules/@electric-sql/pglite/dist/index.js node --test scripts/test-repository-finding-atomic-resolution.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

if (!process.env.PGLITE_MODULE?.startsWith('file:')) {
  throw new Error('PGLITE_MODULE must name the isolated pinned local PGlite module');
}
const { PGlite } = await import(process.env.PGLITE_MODULE);
const migration = await readFile(new URL('../supabase/migrations/20261225070500_repository_finding_atomic_resolution.sql', import.meta.url), 'utf8');
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create table public.repository_verification_runs (
    id uuid primary key, project_id uuid not null, source text not null, repository_provider text not null,
    repository_identifier text not null, branch text not null, commit_sha text not null,
    manifest_hash text not null, overall_status text not null, checks jsonb not null,
    capabilities jsonb not null, runner jsonb not null, signature_verified boolean not null,
    scanned_at timestamptz not null
  );
  create table public.repository_findings (
    id uuid primary key, project_id uuid not null, verification_run_id uuid,
    fingerprint text not null, category text not null, status text not null,
    last_seen_at timestamptz not null, resolved_at timestamptz
  );
  create table public.project_events (
    id uuid primary key default gen_random_uuid(), project_id uuid not null,
    source_event_id text, event_type text not null, severity text not null,
    provider text, decision text, metadata jsonb not null default '{}'::jsonb
  );
  create unique index project_events_dedupe on public.project_events(project_id, source_event_id) where source_event_id is not null;
  create function public.fixture_fail_event() returns trigger language plpgsql as $$
  begin
    if current_setting('test.fail_event', true) = new.event_type then raise exception 'fixture event insert failure'; end if;
    return new;
  end $$;
  create trigger fixture_fail_event before insert on public.project_events for each row execute function public.fixture_fail_event();
`);
await db.exec(migration);
const project = '00000000-0000-4000-8000-000000000001';
const foreign = '00000000-0000-4000-8000-000000000002';
const oldRun = '00000000-0000-4000-8000-000000000010';
const run1 = '00000000-0000-4000-8000-000000000011';
const run2 = '00000000-0000-4000-8000-000000000012';
const run3 = '00000000-0000-4000-8000-000000000013';
const run4 = '00000000-0000-4000-8000-000000000014';
const a = '00000000-0000-4000-8000-000000000021';
const b = '00000000-0000-4000-8000-000000000022';
const c = '00000000-0000-4000-8000-000000000023';
const d = '00000000-0000-4000-8000-000000000024';
const sha = 'a'.repeat(40);
const observed = '2026-12-25T10:00:00Z';
const prior = '2026-12-25T09:00:00Z';
const newer = '2026-12-25T09:30:00Z';
const query = (sql, params = []) => db.query(sql, params);
async function addRun(id, sourceStatus = 'passed') {
  await query(`insert into public.repository_verification_runs
    (id, project_id, source, repository_provider,repository_identifier,branch,commit_sha,manifest_hash,overall_status,checks,capabilities,runner,signature_verified,scanned_at)
    values($1,$2,'active_scan','github','owner/example','main',$3,'hash','warning','[]','[]',$4,true,$5)`,
    [id, project, sha, JSON.stringify({ source_scan_status: sourceStatus, resolution_complete: false }), observed]);
}
async function addFinding(id, tenant, fingerprint, lastSeen = prior) {
  await query(`insert into public.repository_findings(id,project_id,verification_run_id,fingerprint,category,status,last_seen_at)
    values($1,$2,$3,$4,'check','open',$5)`, [id, tenant, oldRun, fingerprint, lastSeen]);
}
async function addProof(id, bindings) {
  const inserted = await query(`insert into public.project_events(project_id,source_event_id,event_type,severity,provider,decision,metadata)
    values($1,$2,'repository_finding_resolution_proof','info','github','source_proof_only',$3) returning id`,
    [project, 'repo-resolution-proof:' + id, JSON.stringify({
      commit_sha: sha, verification_run_id: id, verified_at: observed,
      outcome_state: 'pending_post_update_receipt',
      eligible_finding_fingerprints: bindings.map(x=>x.fingerprint), candidate_bindings: bindings,
    })]);
  return inserted.rows[0].id;
}
const binding = (id, fingerprint, last_seen_at = prior) => ({ id, fingerprint, last_seen_at, verification_run_id: oldRun });
const resolve = async (id, tenant = project) => (await query('select public.resolve_repository_findings_with_receipt($1,$2,$3) as result',[tenant,id,sha])).rows[0].result;
const finalize = async (id) => (await query('select public.finalize_repository_verification_run($1,$2,$3) as result',[project,id,sha])).rows[0].result;
const status = async (id) => (await query('select status from public.repository_findings where id=$1',[id])).rows[0].status;
const runStatus = async (id) => (await query('select overall_status from public.repository_verification_runs where id=$1',[id])).rows[0].overall_status;
const eventCount = async (id, prefix) => Number((await query('select count(*) as n from public.project_events where project_id=$1 and source_event_id=$2',[project,prefix+id])).rows[0].n);
const failEvent = (name) => query("select set_config('test.fail_event',$1,false)",[name]);

test('atomic finding resolution, tenant/CAS binding, idempotent receipt, retained unresolved effective warning', async () => {
  await addRun(run1);
  await addFinding(a,project,'check:a'); await addFinding(b,foreign,'check:b'); await addFinding(c,project,'check:c',newer);
  await addProof(run1,[binding(a,'check:a'),binding(b,'check:b'),binding(c,'check:c')]);
  await assert.rejects(resolve(run1, foreign), /repository_resolution_run_not_verified/);
  assert.deepEqual(await resolve(run1),['check:a']);
  assert.equal(await status(a),'resolved'); assert.equal(await status(b),'open'); assert.equal(await status(c),'open');
  assert.deepEqual(await resolve(run1),['check:a']); assert.equal(await eventCount(run1,'repo-resolution-outcome:'),1);
  assert.deepEqual(await finalize(run1),{sourceStatus:'passed',effectiveStatus:'warning',recordedEffectiveStatus:'warning',unresolvedFindingCount:1});
  assert.equal(await runStatus(run1),'warning');
});
test('outcome insert failure rolls back CAS; pending proof cannot finalize; retry is safe',async () => {
  await addRun(run2); await addProof(run2,[binding(c,'check:c',newer)]);
  await failEvent('repository_finding_source_resolution');
  await assert.rejects(resolve(run2),/fixture event insert failure/);
  assert.equal(await status(c),'open'); assert.equal(await eventCount(run2,'repo-resolution-outcome:'),0);
  await assert.rejects(finalize(run2),/repository_verification_resolution_pending/);
  assert.equal(await runStatus(run2),'warning');
  await failEvent('');
  assert.deepEqual(await resolve(run2),['check:c']); assert.equal(await status(c),'resolved');
  assert.deepEqual(await finalize(run2),{sourceStatus:'passed',effectiveStatus:'passed',recordedEffectiveStatus:'passed',unresolvedFindingCount:0});
  assert.equal(await runStatus(run2),'passed');
  assert.deepEqual(await finalize(run2),{sourceStatus:'passed',effectiveStatus:'passed',recordedEffectiveStatus:'passed',unresolvedFindingCount:0});
  assert.equal(await eventCount(run2,'repo-scan:'),1);
});
test('source pass with a historical unresolved finding remains warning and finalization insert failure rolls back run green',async () => {
  await addRun(run3); await addFinding(d,project,'check:d');
  assert.deepEqual(await finalize(run3),{sourceStatus:'passed',effectiveStatus:'warning',recordedEffectiveStatus:'warning',unresolvedFindingCount:1});
  await addRun(run4); await addProof(run4,[binding(d,'check:d')]); await resolve(run4);
  await failEvent('repository_verification_passed');
  await assert.rejects(finalize(run4),/fixture event insert failure/);
  assert.equal(await runStatus(run4),'warning'); assert.equal(await eventCount(run4,'repo-scan:'),0);
  await failEvent('');
  assert.deepEqual(await finalize(run4),{sourceStatus:'passed',effectiveStatus:'passed',recordedEffectiveStatus:'passed',unresolvedFindingCount:0});
});
test('public and authenticated users cannot execute either RPC',async () => {
  for (const fn of ['repository_resolution_receipt_state','resolve_repository_findings_with_receipt','finalize_repository_verification_run']) {
    for (const [role, expected] of [['anon',false],['authenticated',false],['service_role',true]]) {
      const result = (await query('select has_function_privilege($1,$2,$3) as allowed',[role,'public.'+fn+'(uuid,uuid,text)','EXECUTE'])).rows[0];
      assert.equal(result.allowed,expected);
    }
  }
});
let adversarialRun = 100;
const freshId = () => '00000000-0000-4000-8000-' + (++adversarialRun).toString().padStart(12,'0');
async function insertSyntheticEvent(tenant, sourceId, eventType, provider, decision, metadata, severity = 'info') {
  await query(`insert into public.project_events(project_id,source_event_id,event_type,severity,provider,decision,metadata)
      values($1,$2,$3,$4,$5,$6,$7)`,
    [tenant, sourceId, eventType, severity, provider, decision, JSON.stringify(metadata)]);
}
test('wrong commit, run, provider, kind, state, or subset cannot satisfy an outcome or finalize a green run', async () => {
  const cases = [
    { patch:{commit_sha:'b'.repeat(40)} },
    { patch:{verification_run_id:run1} },
    { patch:{proof_event_id:run1} },
    { provider:'gitlab' },
    { eventType:'unrelated_receipt' },
    { patch:{outcome_state:'pending'} },
    { patch:{resolved_finding_fingerprints:['check:a','check:a']} },
    { patch:{resolved_finding_fingerprints:['check:unknown']} },
    { patch:{resolved_finding_fingerprints:[7]} },
    { patch:{resolved_finding_fingerprints:{id:'check:a'}} },
    { patch:{resolved_finding_fingerprints:[]}, decision:'source_resolution_recorded' },
    { decision:'source_resolution_not_applied' },
    { severity:'warning' },
  ];
  for (const item of cases) {
    const id=freshId(); await addRun(id);
    const proofEventId=await addProof(id,[binding(a,'check:a'),binding(d,'check:d')]);
    const metadata={commit_sha:sha, verification_run_id:id, proof_event_id:proofEventId,resolved_finding_fingerprints:['check:a'], outcome_state:'committed', ...(item.patch??{})};
    await insertSyntheticEvent(project,'repo-resolution-outcome:'+id,item.eventType??'repository_finding_source_resolution',
      item.provider??'github',item.decision??'source_resolution_recorded',metadata,item.severity??'info');
    await assert.rejects(resolve(id),/repository_resolution_outcome_mismatch/);
    await assert.rejects(finalize(id),/repository_resolution_outcome_mismatch/);
    assert.equal(await runStatus(id),'warning');
    assert.equal(await eventCount(id,'repo-scan:'),0);
  }
});
test('reserved proof identity cannot be hidden by wrong kind or provider and orphan outcome never settles', async () => {
  for (const item of [{kind:'wrong_kind'},{provider:'gitlab'},{commit:'b'.repeat(40)},{run:run1},{state:'committed'}]) {
    const id=freshId(); await addRun(id);
    await insertSyntheticEvent(project,'repo-resolution-proof:'+id,item.kind??'repository_finding_resolution_proof',item.provider??'github','source_proof_only',
      {commit_sha:item.commit??sha, verification_run_id:item.run??id, verified_at:observed, outcome_state:item.state??'pending_post_update_receipt',
      candidate_bindings:[binding(a,'check:a')],eligible_finding_fingerprints:['check:a']});
    await assert.rejects(resolve(id),/repository_resolution_proof_mismatch/);
    await assert.rejects(finalize(id),/repository_resolution_proof_mismatch/);
    assert.equal(await runStatus(id),'warning');
  }
  const orphan=freshId(); await addRun(orphan);
  await insertSyntheticEvent(project,'repo-resolution-outcome:'+orphan,'repository_finding_source_resolution','github','source_resolution_not_applied',
    {commit_sha:sha,verification_run_id:orphan,outcome_state:'committed',resolved_finding_fingerprints:[]});
  await assert.rejects(finalize(orphan),/repository_resolution_proof_mismatch/);
  assert.equal(await runStatus(orphan),'warning');
  const foreignOnly=freshId();await addRun(foreignOnly);const foreignProof=await addProof(foreignOnly,[binding(a,'check:a')]);
  await insertSyntheticEvent(foreign,'repo-resolution-outcome:'+foreignOnly,'repository_finding_source_resolution','github','source_resolution_not_applied',
    {commit_sha:sha,verification_run_id:foreignOnly,proof_event_id:foreignProof,outcome_state:'committed',resolved_finding_fingerprints:[]});
  await assert.rejects(finalize(foreignOnly),/repository_verification_resolution_pending/);
  assert.deepEqual(await resolve(foreignOnly),[]);
  assert.deepEqual(await resolve(foreignOnly),[]);
  assert.deepEqual(await finalize(foreignOnly),{sourceStatus:'passed',effectiveStatus:'passed',recordedEffectiveStatus:'passed',unresolvedFindingCount:0});
});
test('prior scan receipt requires exact identity, recorded database state and effective-status semantics', async () => {
  const cases=[
    {patch:{commit_sha:'b'.repeat(40)}},{patch:{verification_run_id:run1}},
    {patch:{branch:'feature'}},{patch:{manifest_hash:'different'}},
    {patch:{source_scan_status:'passed'}},{patch:{effective_status:'passed'}},
    {patch:{open_findings_count:-1}},{patch:{open_findings_count:2}},
    {patch:{failed_checks:['fake-check']}},{patch:{resolution_proof_event_id:run1}},{provider:'gitlab'},
    {kind:'repository_verification_passed'},{decision:'verified'},{severity:'info'},
  ];
  for(const item of cases) {
    const id=freshId();await addRun(id,'warning');
    await query(`update public.repository_verification_runs set runner=$2 where id=$1`,[id,JSON.stringify({source_scan_status:'warning',effective_status:'warning',resolution_complete:true,unresolved_finding_count:0})]);
    const metadata={commit_sha:sha,branch:'main',manifest_hash:'hash',source_scan_status:'warning',effective_status:'warning',
      open_findings_count:0,verification_run_id:id,resolution_proof_event_id:null,resolution_outcome_event_id:null,failed_checks:[],drifted_capabilities:[],failed_usage_assertions:[],...(item.patch??{})};
    await insertSyntheticEvent(project,'repo-scan:'+id,item.kind??'repository_verification_warning',item.provider??'github',item.decision??'attention_required',metadata,item.severity??'warning');
    await assert.rejects(finalize(id),/repository_verification_receipt_mismatch/);
    assert.equal(await runStatus(id),'warning');
  }
  const forged=freshId();await addRun(forged);
  await insertSyntheticEvent(project,'repo-scan:'+forged,'repository_verification_passed','github','verified',
    {commit_sha:sha,branch:'main',manifest_hash:'hash',source_scan_status:'passed',effective_status:'passed',open_findings_count:0,
      verification_run_id:forged,resolution_proof_event_id:null,resolution_outcome_event_id:null,failed_checks:[],drifted_capabilities:[],failed_usage_assertions:[]});
  await assert.rejects(finalize(forged),/repository_verification_receipt_mismatch/);
  assert.equal(await runStatus(forged),'warning');
});
test('idempotent finalize rechecks current open findings without rewriting the historical green receipt', async () => {
  await addFinding('00000000-0000-4000-8000-000000000025',project,'check:newer');
  assert.deepEqual(await finalize(run2),{sourceStatus:'passed',effectiveStatus:'warning',recordedEffectiveStatus:'passed',unresolvedFindingCount:1});
  assert.equal(await runStatus(run2),'passed');
  assert.equal(await eventCount(run2,'repo-scan:'),1);
  await db.exec("grant usage on schema public to service_role; grant select,update on public.repository_verification_runs, public.repository_findings to service_role; grant select,insert on public.project_events to service_role;");
  await db.exec("set role service_role");
  try { assert.deepEqual(await resolve(run2),['check:c']); }
  finally { await db.exec("reset role"); }
  await db.exec("set role anon");
  try { await assert.rejects(resolve(run2), /permission denied/); }
  finally { await db.exec("reset role"); }
});
test.after(async () => { await db.close(); });
