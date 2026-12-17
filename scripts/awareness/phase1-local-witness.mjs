// Real local PostgreSQL + PostgREST witness, only on this disposable hosted test lane.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { canonicalIntent, ZERO_HASH } from '../../src/awareness/envelope.mjs';
import { createAwarenessLedger } from '../../src/awareness/ledger.mjs';
import { proveOAuthWindow } from './phase1-oauth-window-witness.mjs';

const API='http://127.0.0.1:54321';
const scope={project:'founder-control-room',repository:'jussray/founder-control-room',environment:'awareness-test'};
const args={p_project:scope.project,p_repository:scope.repository,p_environment:scope.environment};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
let stage='isolation';
function mask(value){assert.equal(typeof value,'string');assert.ok(value.length>0&&!/[\r\n]/.test(value));console.log('::add-mask::'+value);}
async function main(){
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
  assert.equal(process.env.GITHUB_REPOSITORY,'jussray/founder-control-room');
  assert.ok(['refs/heads/main','refs/heads/feat/awareness-phase1-signed-ledger-20261205'].includes(process.env.GITHUB_REF),'witness ref must be main or the Phase 1 candidate branch');
  assert.equal(process.env.FCR_AWARENESS_ISOLATED,'true');
  const local=JSON.parse(execFileSync('supabase',['status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));
  assert.equal(new URL(local.API_URL).origin,API);
  const db=new URL(local.DB_URL);
  assert.equal(db.protocol,'postgresql:');assert.equal(db.hostname,'127.0.0.1');assert.equal(db.port,'54322');
  assert.equal(db.pathname,'/postgres');assert.equal(db.username,'postgres');assert.equal(db.search,'');assert.equal(db.hash,'');
  const service=local.SERVICE_ROLE_KEY,anon=local.ANON_KEY;mask(service);mask(anon);mask(decodeURIComponent(db.password));
  const psql=(input,extra=[])=>execFileSync('psql',['-X','-q','-A','-t','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54322','-U','postgres','-d','postgres',...extra],{
    input,encoding:'utf8',stdio:['pipe','pipe','pipe'],env:{PATH:process.env.PATH,HOME:process.env.HOME,PGPASSWORD:decodeURIComponent(db.password),PGSSLMODE:'disable',PGCONNECT_TIMEOUT:'5'}
  }).trim();
  stage='apply isolated candidate schema';
  psql('', ['-f','docs/schema-candidates/awareness-phase1.sql']);
  stage='synthetic key registry';
  const fcr=generateKeyPairSync('ed25519');
  const agents=['agent-a','agent-b'].map(agent=>({agent,keyId:agent+'-key',...generateKeyPairSync('ed25519')}));
  for(const a of agents){
    const pem=a.publicKey.export({type:'spki',format:'pem'});
    const encoded=Buffer.from(pem).toString('base64'),fingerprint=sha(a.publicKey.export({type:'spki',format:'der'}));
    psql("insert into fcr_awareness_private_v1.agent_keys(key_id,agent,project,repository,environment,public_key_pem,key_fingerprint,event_types,valid_from) values ('"+a.keyId+"','"+a.agent+"','founder-control-room','jussray/founder-control-room','awareness-test',convert_from(decode('"+encoded+"','base64'),'UTF8'),'"+fingerprint+"',array['github.push'],clock_timestamp()-interval '1 minute');");
  }
  const call=async(name,body,key=service)=>{
    const response=await fetch(API+'/rest/v1/rpc/'+name,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});
    return response.ok?{data:await response.json(),error:null}:{data:null,error:{status:response.status}};
  };
  stage='verify database ACL and API availability';
  assert.equal(psql("select has_function_privilege('anon','public.fcr_awareness_append_v1(jsonb,text)','EXECUTE') or has_function_privilege('authenticated','public.fcr_awareness_append_v1(jsonb,text)','EXECUTE') or has_table_privilege('service_role','fcr_awareness_private_v1.events','INSERT,UPDATE,DELETE,TRUNCATE');"),'f');
  let ready=false;
  for(let n=0;n<10;n++){
    const r=await call('fcr_awareness_head_v1',args);
    if(!r.error){assert.deepEqual(r.data,{sequence:'0',hash:ZERO_HASH});ready=true;break;}
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  assert.ok(ready,'service RPC unavailable');
  assert.ok((await call('fcr_awareness_head_v1',args,anon)).error,'anonymous read must reject');
  assert.ok((await call('fcr_awareness_append_v1',{p_entry:{},p_key_fingerprint:ZERO_HASH},anon)).error,'anonymous append must reject');
  const create=(rpc=call)=>createAwarenessLedger({rpc,ledgerKeyId:'fcr-test-key',ledgerPrivateKey:fcr.privateKey,ledgerPublicKey:fcr.publicKey});
  function packet(agent,deliveryId,overrides={}){
    const now=new Date().toISOString();
    const intent={contract:'fcr/awareness-intent@1',agent:agent.agent,keyId:agent.keyId,...scope,deliveryId,eventType:'github.push',payloadHash:sha(deliveryId),sourceObservedAt:now,issuedAt:now,...overrides};
    return {intent,signature:sign(null,canonicalIntent(intent),agent.privateKey).toString('base64url')};
  }
  stage='concurrent signed append with real CAS collision';
  let initialReads=0,stale=0,release;
  const barrier=new Promise(resolve=>{release=resolve;});
  const race=async(name,body)=>{
    const r=await call(name,body);
    if(name==='fcr_awareness_head_v1'&&initialReads<2){
      assert.equal(r.data?.sequence,'0');initialReads++;
      if(initialReads===2)release();
      await barrier;
    }
    if(name==='fcr_awareness_append_v1'&&r.data?.status==='stale')stale++;
    return r;
  };
  const p1=packet(agents[0],'delivery-one'),p2=packet(agents[1],'delivery-two');
  const results=await Promise.all([create(race).append(p1),create(race).append(p2)]);
  assert.deepEqual(results.map(x=>x.entry.sequence).sort(),['1','2']);
  assert.equal(stale,1);
  stage='duplicate and conflicting delivery';
  const ledger=create();
  const duplicate=await ledger.append(p1);
  assert.equal(duplicate.status,'duplicate');assert.deepEqual(duplicate.entry,results[0].entry);
  await assert.rejects(ledger.append(packet(agents[0],'delivery-one',{payloadHash:'b'.repeat(64)})));
  stage='out-of-order source observations';
  const older=packet(agents[0],'delivery-older',{sourceObservedAt:new Date(Date.now()-60000).toISOString()});
  const third=await ledger.append(older);assert.equal(third.entry.sequence,'3');
  assert.ok(third.entry.intent.sourceObservedAt<results[0].entry.intent.sourceObservedAt);
  stage='revocation between key lookup and atomic commit';
  const revoked=create(async(name,body)=>{
    if(name==='fcr_awareness_append_v1')psql("update fcr_awareness_private_v1.agent_keys set revoked_at=clock_timestamp() where key_id='agent-b-key';");
    return call(name,body);
  });
  await assert.rejects(revoked.append(packet(agents[1],'revocation-race')));
  await assert.rejects(ledger.append(packet(agents[1],'after-revocation')));
  stage='fixed-window comparison and independent database readback';
  const request={scope,anchor:{sequence:'0',hash:ZERO_HASH},through:'3'};
  const a=await ledger.delta(request),b=await create().delta(request);
  assert.deepEqual(a.bytes,b.bytes);assert.equal(a.end.hash,third.entry.hash);
  assert.equal(psql("select count(*) from fcr_awareness_private_v1.events where project='founder-control-room' and environment='awareness-test';"),'3');
  assert.equal(psql("select hash from fcr_awareness_private_v1.heads where project='founder-control-room' and environment='awareness-test';"),a.end.hash);
  await assert.rejects(ledger.delta({...request,through:'4'}));
  assert.throws(()=>psql("update fcr_awareness_private_v1.events set hash=hash where false;"),'ledger update must reject even through owner');
  stage='real OAuth transport and receipt witness';
  await proveOAuthWindow({service,anon,scope,ledgerKeyId:'fcr-test-key',ledgerPublicKey:fcr.publicKey,expectedHash:sha(a.bytes)});
  console.log('AWARENESS_C1_WITNESS '+JSON.stringify({status:'PASS',scope:'synthetic local database only',head:process.env.GITHUB_SHA,events:3,casCollisions:stale,duplicateRows:0,revocationRaceRejected:true,anonymousRejected:true,windowHash:sha(a.bytes),ledgerEnd:a.end.hash,providerEquality:'NOT_VERIFIED',productionVerified:false}));
}
main().catch(()=>{console.error('AWARENESS C1 BLOCKED at '+stage+'; no inferred database or Gate 1 pass');process.exitCode=1;});
