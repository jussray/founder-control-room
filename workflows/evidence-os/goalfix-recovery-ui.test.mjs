import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
test('mounted GoalFix script displays recovery, resends only exact local scope receipt and clears prior display',async()=>{
 const source=readFileSync(new URL('../../public/control-room/goalfix.js',import.meta.url),'utf8');
 class Element {
  constructor(){this.children=[];this.textContent='';this.className='';this.dataset={};}
  appendChild(n){this.children.push(n);return n;}
  replaceChildren(...n){this.children=n;}
  addEventListener(name,fn){this[name]=fn;}
 }
 const form=new Element(),result=new Element(),message=new Element(),submit=new Element();
 const nodes={'goalfix-form':form,'goalfix-result':result,'goalfix-message':message,'goalfix-submit':submit};
 const fields={projectSlug:'fixture',targetRef:'main',desiredOutcome:'verify',expectedVerificationNames:'CI',intentConfirmed:'on',stopCondition:'Stop at exact check'};
 const ref='12345678-1234-4123-8123-123456789abc',sha='a'.repeat(40),calls=[],storage=[];
 let response={ok:false,status:502,body:{error:'fixture',recovery:{status:'recovery_required',stage:'list_verification_signals',head_sha:sha,evidence_ref:ref,corrective_action:'Review exact evidence',next_gate:'exact_head_check_readback'},capabilityDiscovery:{contract:'fcr/goalfix-read-capability@v1',provider:'github',getRef:'present',refRead:'validated_ref',listVerificationSignals:'present',checksRead:'failed_unverified'}}};
 const env={document:{getElementById:id=>nodes[id],createElement:()=>new Element()},FormData:class{entries(){return Object.entries(fields);}},sessionStorage:{getItem:()=>null,setItem:(...v)=>storage.push(v),removeItem:()=>{}},fetch:async(path,opts)=>{assert.equal(path,'/goalfix/inspect');calls.push(JSON.parse(opts.body));return {ok:response.ok,status:response.status,json:async()=>response.body};},console};
 runInNewContext(source,env);
 const submitForm=()=>form.submit({preventDefault(){}});
 const text=n=>[n.textContent,...n.children.map(text)].join(' ');
 await submitForm();assert.match(text(result),/Review exact evidence/);assert.match(text(result),/Registered provider: github/);assert.equal(calls[0].recoveryEvidenceRef,undefined);
 await submitForm();assert.equal(calls[1].recoveryEvidenceRef,ref);
 fields.targetRef='next';await submitForm();assert.equal(calls[2].recoveryEvidenceRef,undefined);
 response={ok:false,status:401,body:{error:'signed out'}};await submitForm();assert.equal(result.children.length,0);
 assert.equal(storage.length,0);
});

test('existing GoalFix tap renders exact-head UNKNOWN triage, declared intents and no active controls',async()=>{
 const source=readFileSync(new URL('../../public/control-room/goalfix.js',import.meta.url),'utf8');
 class Element {
  constructor(){this.children=[];this.textContent='';this.className='';this.dataset={};this.disabled=false}
  appendChild(n){this.children.push(n);return n}
  append(...n){this.children.push(...n)}
  replaceChildren(...n){this.children=n}
  addEventListener(name,fn){this[name]=fn}
 }
 const form=new Element(),result=new Element(),message=new Element(),submit=new Element();
 const nodes={'goalfix-form':form,'goalfix-result':result,'goalfix-message':message,'goalfix-submit':submit};
 const fields={projectSlug:'chief-ai-machine',targetRef:'main',desiredOutcome:'verify',expectedVerificationNames:'CI',intentConfirmed:'on',stopCondition:'Stop at exact check'};
 const sha='a'.repeat(40),calls=[];
 const triage={status:'preview',schemaVersion:'fcr.incident-triage/v2',headSha:sha,manifestSourceVerified:false,
   executionAllowed:false,mutationAuthorized:false,retryAuthorized:false,killSwitchAuthorized:false,founderApprovalGranted:false,
   checks:[{checkId:'chief.auth.integrity',priority:'P0',lastResult:'UNKNOWN',evidenceKind:'runtime',
      declaredFailAction:'kill-switch',blockedBy:[],blastRadius:['chief.signal.loop']},
    {checkId:'chief.signal.loop',priority:'P1',lastResult:'UNKNOWN',evidenceKind:'runtime',
      declaredFailAction:'auto-retry',blockedBy:['chief.auth.integrity'],blastRadius:[]}]};
 const body={project:{name:'Chief'},target:{name:'main',commitSha:sha},proof:[],incidentTriage:triage};
 let response=body, release;
 const pending=new Promise(resolve=>{release=resolve});
 let hold=true;
 const env={document:{getElementById:id=>nodes[id],createElement:()=>new Element()},FormData:class{entries(){return Object.entries(fields)}},
   sessionStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async(path,opts)=>{
    assert.equal(path,'/goalfix/inspect');calls.push(JSON.parse(opts.body));
    if(hold)await pending;
    return {ok:true,status:200,json:async()=>response};
   },console};
 runInNewContext(source,env);
 const submitForm=()=>form.submit({preventDefault(){}});
 const text=n=>[n.textContent,...n.children.map(text)].join(' ');
 const first=submitForm();await submitForm();assert.equal(calls.length,1);
 hold=false;release();await first;
 assert.match(text(result),/INCIDENT TRIAGE · READ-ONLY PREVIEW/);
 assert.match(text(result),/Manifest source and all runtime\/evaluation\/provider checks remain UNKNOWN/);
 assert.match(text(result),/chief.auth.integrity · P0 · UNKNOWN/);
 assert.match(text(result),/declared intent: founder-only kill-switch request. Not executed/);
 assert.match(text(result),/Awaiting upstream evidence: chief.auth.integrity/);
 assert.match(text(result),/No switch state, retry, execution, or release is confirmed/);
 response={...body,incidentTriage:{...triage,headSha:'b'.repeat(40)}};
 await submitForm();assert.match(text(result),/No bounded exact-head triage preview/);assert.doesNotMatch(text(result),/chief.auth.integrity · P0/);
 response={...body,incidentTriage:{...triage,killSwitchAuthorized:true}};
 await submitForm();assert.match(text(result),/No bounded exact-head triage preview/);assert.doesNotMatch(text(result),/chief.auth.integrity · P0/);
 response={...body,incidentTriage:{status:'not_found_or_denied',manifestSourceVerified:false}};
 await submitForm();assert.match(text(result),/Manifest unavailable: missing or access denied/);
 assert.doesNotMatch(text(result),/chief.auth.integrity · P0/);
});
