// Run in an isolated in-memory database; never accepts a remote database URL.
import { pathToFileURL } from 'node:url';
const moduleRef = process.env.PGLITE_MODULE_PATH
  ? pathToFileURL(process.env.PGLITE_MODULE_PATH).href
  : '@electric-sql/pglite';
const { PGlite } = await import(moduleRef);
import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const db=new PGlite();let n=0;const step=async(name,f)=>{await f();n++;console.log('PASS '+name)};
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002',asset='00000000-0000-4000-8000-000000000003',license='00000000-0000-4000-8000-000000000004',grant='00000000-0000-4000-8000-000000000005',event='00000000-0000-4000-8000-000000000006',other='00000000-0000-4000-8000-000000000007',digest='a'.repeat(64);
try{
await db.exec('create role anon; create role authenticated; create role service_role; create table public.projects(id uuid primary key);');
const sql=readFileSync(new URL('../docs/schema-candidates/ip_protection_postgres.sql', import.meta.url),'utf8');await db.exec(sql.replace(/rollback;\s*$/,'commit;'));
await step('all ten IP tables have RLS enabled',async()=>{const r=await db.query("select tablename,rowsecurity from pg_tables where schemaname='public' and tablename like 'ip_%'");assert.equal(r.rows.length,10);assert.ok(r.rows.every(x=>x.rowsecurity));});
await step('no anon/authenticated reads or service-role writes',async()=>{const r=await db.query("select bool_and(not has_table_privilege('anon','public.'||tablename,'SELECT') and not has_table_privilege('authenticated','public.'||tablename,'SELECT') and has_table_privilege('service_role','public.'||tablename,'SELECT') and not has_table_privilege('service_role','public.'||tablename,'INSERT') and not has_table_privilege('service_role','public.'||tablename,'UPDATE') and not has_table_privilege('service_role','public.'||tablename,'DELETE')) as ok from pg_tables where schemaname='public' and tablename like 'ip_%'");assert.equal(r.rows[0].ok,true);});
await db.query('insert into public.projects values($1),($2)',[a,b]);
await db.query("insert into public.ip_assets(id,tenant_id,project_id,asset_key,asset_type,visibility,source_ref) values($1,'t1',$2,'asset','repository','public','fixture')",[asset,a]);
await db.query("insert into public.ip_license_reviews(id,tenant_id,project_id,asset_id,artifact_digest,review_state,evidence_ref,expires_at,reviewed_at) values($1,'t1',$2,$3,$4,'verified','fixture','2027-01-01',now())",[license,a,asset,digest]);
const grantSql="insert into public.ip_access_grants(id,tenant_id,project_id,asset_id,recipient_subject,license_id,artifact_digest,authority,state,expires_at) values($1,$2,$3,$4,'r1',$5,$6,$7,'suspended','2027-01-01')";
await db.query(grantSql,[grant,'t1',a,asset,license,digest,'fcr-mediated']);
await db.query(grantSql,[other,'t1',a,asset,license,digest,'independent-copy']);
await step('cross-tenant and cross-project license references rejected',async()=>{await assert.rejects(db.query(grantSql,['00000000-0000-4000-8000-000000000008','t2',a,asset,license,digest,'fcr-mediated']));await assert.rejects(db.query(grantSql,['00000000-0000-4000-8000-000000000009','t1',b,asset,license,digest,'fcr-mediated']));});
const eventSql=`insert into public.ip_control_events(event_id,phase,tenant_id,project_id,grant_id,scope,action,approval_id,receipt_id,receipt_digest,signing_kid,signature_algorithm,signature,prior_version,new_version,global_revision,project_revision,payload_digest,provider_outcome,provider_ref) values($1,$2,'t1',$3,$4,'grant','revoke',$5,$6,$7,'fixture-kid','ES256','fixture-only',1,2,1,1,$7,$8,$9)`;
await step('orphan outcome rejected even with synthetic signed-looking fields',async()=>await assert.rejects(db.query(eventSql,[event,'outcome',a,grant,'ap1','out1',digest,'verified','fixture-provider'])));
await db.query(eventSql,[event,'authorization',a,grant,'ap1','auth1',digest,'pending',null]);
await step('reused approval id rejected',async()=>await assert.rejects(db.query(eventSql,['00000000-0000-4000-8000-000000000010','authorization',a,grant,'ap1','auth2',digest,'pending',null])));
await step('verified outcome without provider readback ref rejected',async()=>await assert.rejects(db.query(eventSql,[event,'outcome',a,grant,'ap1','out1',digest,'verified',null])));
await step('pending reference cannot affect independent copies or different grant',async()=>await assert.rejects(db.query('update public.ip_access_grants set pending_event_id=$1 where id=$2',[event,other])));
await db.query('update public.ip_access_grants set pending_event_id=$1 where id=$2',[event,grant]);
await step('outcome for different grant cannot reuse authorization digest',async()=>await assert.rejects(db.query(eventSql,[event,'outcome',a,other,'ap1','out1',digest,'verified','fixture-provider'])));
await step('valid scoped pending authorization and matching verified outcome can be stored in isolated fixture',async()=>{await db.query(eventSql,[event,'outcome',a,grant,'ap1','out1',digest,'verified','fixture-provider']);const r=await db.query('select count(*)::int as n from public.ip_control_events where event_id=$1',[event]);assert.equal(r.rows[0].n,2);});
console.log(`${n} isolated schema assertions passed. Synthetic records; no production grants or provider action.`);
}finally{await db.close();}
