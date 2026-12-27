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
