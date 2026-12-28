// Local viewer for the separately collected R3 diagnostic. No provider calls,
// upload, durable storage, authority or signature verification are implied.
const CONTRACT='fcr/cloudflare-public-domain-audit@v1';
const FCR='foundercontrolroom.org', JUSS='jussco.company';
const expected=new Map([
 ...['olympus','athena','zeus','poseidon','hades','persephone','hermes','medusa','sarissa','aegis','soul','www.olympus'].map(n=>[n+'.'+FCR,null]),
 ['aegis.'+JUSS,['aegis-public','worker']],['www.aegis.'+JUSS,['aegis-public','worker']],
 ['sarissa.'+JUSS,['sarissa','pages']],['www.sarissa.'+JUSS,['sarissa','pages']],
 ['medusa.'+JUSS,['jussco-canonical-aliases','worker']],['www.medusa.'+JUSS,['medusa-public-review','worker']],
 ['sol.'+JUSS,['sol-jussco-site','worker']],['www.sol.'+JUSS,['sol-www-redirect','worker']],
 ['sol.'+FCR,['solcontinuity-public-site','worker-route-and-pages']],['www.sol.'+FCR,['solcontinuity-public-site','worker']],
]);
const allowedServices=new Set(['olympus-public',...[...expected.values()].filter(Boolean).map(v=>v[0])]);
const MAX=64*1024, HOUR=3600000, SHA=/^[a-f0-9]{40}$/, DIGEST=/^[a-f0-9]{64}$/, ID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const allowed=(x,choices)=>choices.includes(x);
const safeDate=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x?Date.parse(x):NaN;
const nullable=(x,regex)=>x===null||(typeof x==='string'&&regex.test(x));
const fail=()=>{throw Error('Receipt could not be validated. No status imported.');};
const flags=['providerEvidenceIndependentlyVerifiedByScript','deploymentAuthorized','providerMutationAuthorized','runtimeVerified'];

function httpRow(http){
 if(!http||http.bodyBytesRead!==0||!allowed(http.transport,['TRANSPORT_UNVERIFIED','EDGE_CHALLENGE','ACCESS_DENIAL','REDIRECT_NOT_FOLLOWED','UNEXPECTED_FINAL_URL','HTTP_200_UNVERIFIED_IDENTITY','HTTP_503_UNCLASSIFIED_CAUSE','HTTP_OTHER']))fail();
 if(http.status===null){if(http.transport!=='TRANSPORT_UNVERIFIED')fail();return{status:null,transport:http.transport};}
 if(!Number.isSafeInteger(http.status)||http.status<100||http.status>599||typeof http.finalUrlMatched!=='boolean'||!allowed(http.edgeMitigation,['absent','challenge','other']))fail();
 const s=http.status;
 const transport=http.edgeMitigation==='challenge'?'EDGE_CHALLENGE':s===401||s===403?'ACCESS_DENIAL':s>=300&&s<400?'REDIRECT_NOT_FOLLOWED':!http.finalUrlMatched?'UNEXPECTED_FINAL_URL':s===200?'HTTP_200_UNVERIFIED_IDENTITY':s===503?'HTTP_503_UNCLASSIFIED_CAUSE':'HTTP_OTHER';
 if(transport!==http.transport)fail();
 return {status:s,transport};
}
function evidenceRow(e){
 if(e===null)return null;
 if(!e||!allowed(e.binding,['bound','unbound','unknown'])||!allowed(e.coverage,['complete','incomplete'])||!allowed(e.surface,['worker','pages','worker-route-and-pages','none'])||!allowed(e.sourceEvidence,['none','provider-native','unknown'])||!allowed(e.ancestry,['ancestor','different','unknown'])||!nullable(e.mainSha,SHA)||!nullable(e.deployedSha,SHA)||!nullable(e.activeId,ID)||(e.target!==null&&!allowedServices.has(e.target)))fail();
 if(e.binding==='unbound'&&(e.coverage!=='complete'||e.surface!=='none'||e.target!==null||e.activeId!==null||e.deployedSha!==null||e.sourceEvidence==='provider-native'))fail();
 if(e.binding==='bound'&&(e.surface==='none'||!e.target))fail();
 if(e.sourceEvidence==='provider-native'&&(e.binding!=='bound'||e.surface==='worker-route-and-pages'||!e.activeId||!e.mainSha||!e.deployedSha))fail();
 if(e.ancestry!=='unknown'&&(e.sourceEvidence!=='provider-native'||e.mainSha===e.deployedSha))fail();
 return {binding:e.binding,coverage:e.coverage,surface:e.surface,target:e.target,activeId:e.activeId,mainSha:e.mainSha,deployedSha:e.deployedSha,sourceEvidence:e.sourceEvidence,ancestry:e.ancestry};
}
export async function validateDomainReceipt(text,now=Date.now(),cryptoApi=globalThis.crypto){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX||!Number.isFinite(now))fail();
 let data;try{data=JSON.parse(text);}catch{fail();}
 if(!data||data.contract!==CONTRACT||!nullable(data.receiptSha256,DIGEST)||data.receiptSha256===null||flags.some(k=>data[k]!==false)||!Array.isArray(data.results)||!Number.isSafeInteger(data.inputCount)||data.inputCount!==data.results.length||data.inputCount<1||data.inputCount>expected.size)fail();
 const observed=safeDate(data.observedAt),inv=data.inventoryObservedAt===null?null:safeDate(data.inventoryObservedAt);
 if(!(observed<=now)||!allowed(data.evidenceInputState,['missing','recent-supplied','historical-supplied'])||((inv===null)!==(data.evidenceInputState==='missing'))||(inv!==null&&(!(inv<=observed)||(observed-inv<=HOUR)!==(data.evidenceInputState==='recent-supplied'))))fail();
 const {receiptSha256,...body}=data;
 const bytes=await cryptoApi.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)));
 if([...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('')!==receiptSha256)fail();
 const seen=new Set(),rows=[];
 for(const r of data.results){
  if(!r||!expected.has(r.hostname)||seen.has(r.hostname)||r.observationState!==data.evidenceInputState||r.tlsCertificateVerified!==false||r.runtimeIdentityVerified!==false||r.userJourneyVerified!==false)fail();
  seen.add(r.hostname);
  const http=httpRow(r.http),e=evidenceRow(r.evidence),pair=expected.get(r.hostname);
  if(data.evidenceInputState==='missing'&&e!==null)fail();
  let binding=data.evidenceInputState==='recent-supplied'&&e?.coverage==='complete'?e.binding:'unknown';
  if(binding==='bound'&&(!pair||e.target!==pair[0]||e.surface!==pair[1]))binding='mismatch';
  let source='UNVERIFIED';
  if(binding==='bound'&&e.sourceEvidence==='provider-native')source=e.mainSha===e.deployedSha?'REPORTED_EXACT_PROVIDER_SOURCE':e.ancestry==='ancestor'?'REPORTED_STALE_ANCESTOR':'REPORTED_DIFFERENT_SOURCE';
  if(r.binding!==binding||r.source!==source)fail();
  const historical=now-observed>HOUR||(inv!==null&&now-inv>HOUR);
  rows.push({hostname:r.hostname,http,binding:historical?'historical · '+binding:binding,source:historical?'historical · '+source:source,expectedService:pair?.[0]??'Not confirmed',observedService:e?.target??'Unknown',mainSha:e?.mainSha??null,deployedSha:e?.deployedSha??null});
 }
 return {receiptSha256,observedAt:data.observedAt,inventoryObservedAt:data.inventoryObservedAt,asOf:new Date(now).toISOString(),historical:now-observed>HOUR||(inv!==null&&now-inv>HOUR),scopeCount:expected.size,rows};
}
async function founderSession(fetcher=globalThis.fetch){
 try{
  const res=await fetcher('/auth/me',{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'}});
  if(!res.ok||res.redirected||!res.headers.get('content-type')?.includes('application/json'))return null;
  const body=await res.json(),user=body?.success===true?body.data?.founder:null;
  return typeof user?.userId==='string'&&user.userId.length>0?user.userId:null;
 }catch{return null;}
}

export async function mountDomainReceiptViewer(root,fetcher=globalThis.fetch){
 const panel=document.createElement('section');panel.className='truth-panel';panel.dataset.domainReceiptViewer='';panel.setAttribute('aria-label','Public domain diagnostic');
 const heading=document.createElement('h3');heading.textContent='Public domain diagnostic';
 const note=document.createElement('p');note.textContent='Import a local R3 JSON observation. Not live monitoring, provider authentication, TLS, visual parity, customer journeys or release approval. No file is sent anywhere.';
 const status=document.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.textContent='Checking founder session…';
 const body=document.createElement('div');panel.append(heading,note,status,body);root.append(panel);
 const owner=await founderSession(fetcher);if(!panel.isConnected)return;
 if(!owner){status.textContent='Founder session unavailable. Import disabled.';return;}
 const label=document.createElement('label');label.textContent='Local diagnostic JSON (64 KiB maximum) ';
 const file=document.createElement('input');file.type='file';file.accept='application/json,.json';label.append(file);
 const clear=document.createElement('button');clear.type='button';clear.className='truth-small-button';clear.textContent='Clear local view';
 const result=document.createElement('div');body.append(label,clear,result);status.textContent='No receipt imported.';
 let generation=0;
 const reset=()=>{generation++;file.value='';result.replaceChildren();status.textContent='No receipt imported.';};
 clear.addEventListener('click',reset);
 file.addEventListener('change',async()=>{
  const current=++generation;result.replaceChildren();status.textContent='Validating local receipt…';
  const selected=file.files?.[0];file.value='';
  const active=()=>panel.isConnected&&current===generation;
  try{
   if(!selected||selected.size>MAX)fail();
   const before=await founderSession(fetcher);if(!active())return;if(before!==owner)fail();
   const receipt=await validateDomainReceipt(await selected.text());
   const after=await founderSession(fetcher);if(!active())return;if(after!==owner)fail();
   status.textContent='Imported unsigned observation; hash matches. '+(receipt.historical?'Historical; refresh evidence.':'Current only as of import time.');
   const stamp=document.createElement('p');stamp.textContent='HTTP observed: '+receipt.observedAt+' · provider input: '+(receipt.inventoryObservedAt??'none')+' · imported: '+receipt.asOf;
   const count=document.createElement('p');count.textContent=receipt.rows.length+' of '+receipt.scopeCount+' allowlisted hosts reported (coverage, not launch readiness).';
   const progress=document.createElement('progress');progress.max=receipt.scopeCount;progress.value=receipt.rows.length;progress.setAttribute('aria-label','Receipt host coverage');
   const list=document.createElement('div');list.className='truth-card-stack';
   for(const r of receipt.rows){
    const row=document.createElement('article');row.className='truth-panel';
    const title=document.createElement('h4');title.textContent=r.hostname;row.append(title);
    for(const [k,v] of [['HTTP',r.http.status===null?'Unknown':String(r.http.status)],['Transport',r.http.transport],['Binding',r.binding],['Expected service',r.expectedService],['Reported service',r.observedService],['Source',r.source],['Reported main SHA',r.mainSha??'Unknown'],['Reported deployed SHA',r.deployedSha??'Unknown'],['TLS / runtime / visual / journey','Not verified']]){
     const line=document.createElement('p');line.className='truth-receipt-row';const name=document.createElement('span'),value=document.createElement('strong');name.textContent=k;value.textContent=v;line.append(name,value);row.append(line);
    }list.append(row);
   }
   result.append(stamp,count,progress,list);
  }catch{if(active()){result.replaceChildren();status.textContent='Receipt or founder session could not be validated. No status imported.';}}
 });
}
