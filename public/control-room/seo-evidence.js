// Existing Founder Truth Console owns navigation; these panels make no client-side provider calls.
const BASE='/dashboard/truth/intelligence';
function node(tag,text='',className=''){
 const e=document.createElement(tag);
 if(text)e.textContent=text;
 if(className)e.className=className;
 return e;
}
function row(label,value){
 const wrap=node('div','','truth-receipt-row');
 wrap.append(node('span',label),node('strong',String(value??'Unknown')));
 return wrap;
}
function panel(root,title,subtitle){
 const area=node('section','','panel');
 area.dataset.truthScreen='true';
 area.append(node('h2',title),node('p',subtitle,'muted'));
 root.replaceChildren(area);
 return area;
}
async function request(url,body){
 const response=await fetch(url,{method:body?'POST':'GET',credentials:'same-origin',
   cache:'no-store',headers:{Accept:'application/json',
     ...(body?{'Content-Type':'application/json'}:{})},
   ...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(String(data.error??'provider_unavailable'));
 return data;
}
function section(parent,title,items){
 parent.append(node('h3',title));
 const group=node('div','','truth-operation-receipt');
 if(!items.length)group.append(node('p','No verified data returned.','muted'));
 for(const item of items)group.append(item);
 parent.append(group);
}
export async function renderSeoIntelligence(root){
 const view=panel(root,'Search Console · sitemap processing and indexing',
   'Read-only Google Search Console snapshots. A submitted sitemap does not prove that Google indexed its URLs.');
 const label=node('label','Published property to inspect');
 const siteSelect=node('select');
 siteSelect.setAttribute('aria-label','Published Search Console site');
 for(const option of [
   {value:'jussco',title:'Juss & Co · jussco.company'},
   {value:'fcr',title:'Founder Control Room · foundercontrolroom.org'}
 ]){
   const item=node('option',option.title);
   item.value=option.value;
   siteSelect.append(item);
 }
 siteSelect.value='jussco';
 label.append(siteSelect);
 const state=node('p','Not checked. Provider connection status unknown.','muted');
 state.setAttribute('role','status');
 state.setAttribute('aria-live','polite');
 const results=node('div');
 view.append(label,state,results);
 let readSequence=0;
 const refresh=async()=>{
   const id=++readSequence,selected=siteSelect.value;
   results.replaceChildren();
   state.textContent='Reading authorized '+(selected==='jussco'?'Juss & Co':'Founder Control Room')+' Search Console data…';
   siteSelect.disabled=true;
   try{
     const data=await request(BASE+'/seo?site='+encodeURIComponent(selected));
     if(id!==readSequence)return;
     const expected=selected==='jussco'?'sc-domain:jussco.company':'https://www.foundercontrolroom.org/';
     if(data.property!==expected)throw Error('PROPERTY_MISMATCH');
     state.textContent='Observed '+String(data.checkedAt??'unknown')+' · '+String(data.property);
     section(results,'Submitted sitemaps',(data.sitemaps??[]).map(item=>{
       const article=node('article','','truth-evidence-card');
       article.append(row('Path',item.path),row('Pending',item.isPending===true?'Yes':
         item.isPending===false?'No':'Unknown'),row('Errors',item.errors),
         row('Warnings',item.warnings),row('Last submitted',item.lastSubmitted),
         row('Last downloaded',item.lastDownloaded));
       return article;
     }));
     section(results,'Google URL inspection · sampled published pages',(data.pages??[]).map(item=>{
       const article=node('article','','truth-evidence-card');
       article.append(row('URL',item.url),row('Inspection',item.status),
         row('Google verdict',item.verdict),row('Coverage',item.coverageState),
         row('Indexing policy',item.indexingState),row('Last crawl',item.lastCrawlTime));
       return article;
     }));
     section(results,'Evidence limits',(data.limitations??[]).map(str=>node('p',str,'muted')));
     results.append(node('p','Property-wide indexed-page count: not available from these sampled Google inspections.','muted'));
     results.append(node('p','SEO: verify canonical pages and sitemap accuracy. AEO/GEO: publish only evidence-backed claims; never expose private app content.','muted'));
   }catch(e){
     if(id!==readSequence)return;
     state.textContent='Search Console not connected or unavailable: '+String(e.message??'provider_unavailable');
     results.append(node('p','Google Search Console read-only OAuth access to the selected property is required. No sitemap or indexing status has been inferred.','muted'));
   }finally{if(id===readSequence)siteSelect.disabled=false;}
 };
 siteSelect.addEventListener('change',()=>void refresh());
 await refresh();
}
function evidenceFields(parent,index){
 const group=node('fieldset');
 group.append(node('legend','Evidence '+index));
 const source=node('input');source.name='source';source.maxLength=400;source.required=true;
 source.placeholder='Evidence source / citation';source.setAttribute('aria-label','Evidence source '+index);
 const text=node('textarea');text.name='text';text.maxLength=1200;text.required=true;
 text.placeholder='What the evidence actually establishes';text.setAttribute('aria-label','Evidence text '+index);
 group.append(source,text);parent.append(group);
 return group;
}
function list(parent,title,values){
 const box=node('section');box.append(node('h3',title));
 const ul=node('ul');for(const str of values)ul.append(node('li',str));
 box.append(ul);parent.append(box);
}
export async function renderEvidenceIntelligence(root){
 const view=panel(root,'Owner Evidence Challenger · AI Gateway',
   'Supply a claim and supporting evidence. The model identifies gaps and next verification gates; it cannot grant approval or independently verify your sources.');
 const form=node('form','','stack');
 const label=node('label','Claim to examine');const claim=node('textarea');
 claim.required=true;claim.maxLength=3000;claim.placeholder='One falsifiable claim; keep private customer information out.';
 label.append(claim);form.append(label);
 const group=node('div');const add=node('button','Add evidence');
 add.type='button';const submit=node('button','Analyze evidence gaps');
 submit.type='submit';
 const fields=[];
 const addField=()=>{
   if(fields.length>=12){add.disabled=true;return;}
   fields.push(evidenceFields(group,fields.length+1));
   if(fields.length===12)add.disabled=true;
 };
 add.addEventListener('click',addField);addField();
 const consentLabel=node('label','I explicitly authorize sending this claim and evidence to the configured AI model. I have removed secrets and unrelated personal data.');
 const consent=node('input');
 consent.type='checkbox';consent.required=true;consent.setAttribute('aria-label','Authorize evidence transfer to AI Gateway');
 consentLabel.prepend(consent);
 const status=node('p','FCR does not save or publish this submission. Your claim and evidence are sent through Cloudflare AI Gateway to the configured model provider, which may process them under its policies. Do not enter secrets or private customer data.','muted');
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const result=node('section');
 form.append(group,add,consentLabel,submit,status);
 view.append(form,result);
 form.addEventListener('submit',async ev=>{
   ev.preventDefault();submit.disabled=true;result.replaceChildren();
   status.textContent='Reviewing untrusted evidence through the configured gateway…';
   const evidence=fields.map((field,i)=>({
     id:'e'+(i+1),
     source:field.querySelector('[name=source]').value,
     text:field.querySelector('[name=text]').value
   })).filter(x=>x.source.trim()&&x.text.trim());
   try{
     const data=await request(BASE+'/review',{claim:claim.value,evidence,shareEvidenceWithModel:consent.checked});
     status.textContent='Advisory result · '+String(data.checkedAt??'unknown')+
       ' · '+String(data.model??'model unavailable');
     list(result,'Evidence gaps',(data.gaps??[]).map(x=>String(x.issue)+' · refs: '+
       (x.evidenceIds??[]).join(', ')));
     list(result,'Attack questions',data.attackQuestions??[]);
     result.append(row('Recommended gate',data.nextGate?.gate),
       node('p',String(data.nextGate?.reason??'')));
     list(result,'Proof required next',data.nextGate?.requiredEvidence??[]);
     result.append(node('p','Input fingerprint: '+String(data.receipt?.inputSha256??'unknown'),'muted'),
       node('p','MODEL ANALYSIS, NOT INDEPENDENT FACT VERIFICATION. No deploy, merge, publication or payment authority.','muted'));
   }catch(e){
     status.textContent='Review unavailable: '+String(e.message??'gateway_unavailable')+
       '. No model conclusions were invented.';
   }finally{submit.disabled=false;}
 });
}

export async function renderTruthWeaverResearch(root){
 const view=panel(root,'TruthWeaver · Legal Research',
   'Founder-only, consented research. The minimized source fingerprint is stored as pending context evidence on the selected claim; raw research is not saved or treated as verified.');
 view.dataset.truthScreen='truth-legal-research';
 const form=node('form','','stack');
 form.id='truthweaver-research';
 const projectLabel=node('label','Project');
 const project=node('select');project.name='project';project.required=true;
 project.setAttribute('aria-label','Project scope');
 projectLabel.append(project);
 const claimLabel=node('label','Claim to attach the receipt to');
 const claim=node('select');claim.name='claimId';claim.required=true;claim.disabled=true;
 claim.setAttribute('aria-label','Claim to attach the legal research receipt to');
 claimLabel.append(claim);
 const questionLabel=node('label','Research question');
 const question=node('textarea');question.name='question';question.required=true;
 question.maxLength=1200;question.placeholder='What current legal or regulatory requirements apply?';
 question.setAttribute('aria-label','Research question');
 questionLabel.append(question);
 const placeLabel=node('label','Jurisdiction or place');
 const place=node('input');place.name='place';place.required=true;place.maxLength=220;
 place.placeholder='Pennsylvania, United States';place.setAttribute('aria-label','Jurisdiction or place');
 placeLabel.append(place);
 const eventLabel=node('label','Relevant event date (optional)');
 const eventDate=node('input');eventDate.type='date';eventDate.name='eventDate';
 eventDate.setAttribute('aria-label','Relevant event date');
 eventLabel.append(eventDate);
 const asOfLabel=node('label','Research as-of date (optional)');
 const asOfDate=node('input');asOfDate.type='date';asOfDate.name='asOfDate';
 asOfDate.setAttribute('aria-label','Research as-of date');
 asOfLabel.append(asOfDate);
 const consentLabel=node('label','I explicitly consent to sending this project scope, question, jurisdiction and any dates I entered to TruthWeaver. I have excluded secrets and unrelated personal information.');
 const consent=node('input');consent.type='checkbox';consent.name='shareWithModel';consent.required=true;
 consent.setAttribute('aria-label','Authorize sending this research request to TruthWeaver');
 consentLabel.prepend(consent);
 const submit=node('button','Run legal research');submit.type='submit';submit.disabled=true;
 const status=node('p','Loading registered projects and claims…','muted');
 status.id='truthweaver-research-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const results=node('section');
 form.append(projectLabel,claimLabel,questionLabel,placeLabel,eventLabel,asOfLabel,consentLabel,submit);
 view.append(form,status,results);
 let projects=[];
 let claims=[];
 const populateClaims=()=>{
   const selected=projects.find(item=>item.slug===project.value);
   const available=claims.filter(item=>item.project_id===selected?.id);
   claim.replaceChildren();
   const placeholder=node('option','Select a claim');placeholder.value='';placeholder.disabled=true;placeholder.selected=true;
   claim.append(placeholder);
   for(const item of available){
     const option=node('option',String(item.statement??'').slice(0,120)+' · revision '+String(item.revision??'unknown'));
     option.value=item.id;claim.append(option);
   }
   claim.disabled=available.length===0;
   submit.disabled=available.length===0;
   status.textContent=available.length
     ?'Choose a claim, enter the research question and jurisdiction, then explicitly consent before sending.'
     :'No claim exists for this project. Create a Truth Console claim before requesting research.';
 };
 project.addEventListener('change',populateClaims);
 try{
   const [projectData,claimData]=await Promise.all([
     request('/dashboard/truth/projects'),
     request('/dashboard/truth/claims')
   ]);
   projects=Array.isArray(projectData.projects)?projectData.projects:[];
   claims=Array.isArray(claimData.claims)?claimData.claims:[];
   project.replaceChildren();
   const placeholder=node('option','Select a project');placeholder.value='';placeholder.disabled=true;placeholder.selected=true;
   project.append(placeholder);
   for(const item of projects){
     const option=node('option',String(item.name??item.slug));
     option.value=item.slug;project.append(option);
   }
   project.disabled=projects.length===0;
   if(projects.length){
     project.value=projects[0].slug;
     populateClaims();
   }else{
     status.textContent='No registered projects are available for legal research.';
     submit.disabled=true;
   }
 }catch(error){
   status.textContent='Project and claim scope unavailable: '+String(error.message??'truth_scope_unavailable');
   submit.disabled=true;
 }
 form.addEventListener('submit',async ev=>{
   ev.preventDefault();
   if(!consent.checked||!claim.value)return;
   submit.disabled=true;results.replaceChildren();
   status.textContent='Requesting source-bound research…';
   const payload={
     project:project.value,
     claimId:claim.value,
     question:question.value.trim(),
     place:place.value.trim(),
     ...(eventDate.value?{eventDate:eventDate.value}:{}),
     ...(asOfDate.value?{asOfDate:asOfDate.value}:{}),
     shareWithModel:true
   };
   try{
     const data=await request(BASE+'/legal-research',payload);
     const receipt=data.evidenceReceipt;
     const persistence=data.persistenceReceipt;
     if(!receipt||receipt.schema!=='juss/legal-evidence-receipt@v1'||
       receipt.authorizing!==false||receipt.complianceVerified!==false||
       !persistence||persistence.schema!=='fcr/legal-research-persistence@v1')
       throw Error('invalid_legal_evidence_receipt');
     const persisted=persistence.state==='persisted';
     const invalidatedCount=Number(persistence.invalidatedContinuityCount??0);
     status.textContent=persisted
       ?'Research returned · minimized receipt persisted as pending context evidence · '+invalidatedCount+' prior continuity marker(s) invalidated.'
       :'Research returned, but FCR could not persist the receipt. Findings remain advisory and are not evidence yet.';
     results.append(
       row('Project',receipt.project),
       row('Research status',receipt.researchStatus),
       row('Source freshness',receipt.freshness),
       row('Observed at',receipt.observedAt),
       row('Continuity fingerprint',receipt.fingerprint),
       row('Persistence state',persistence.state),
       row('Claim',persistence.claimId??'Unknown'),
       row('Evidence record',persistence.evidenceId??persistence.error??'Unknown'),
       row('Evidence status',persistence.evidenceStatus??'not persisted'),
       row('Claim revision',persistence.claimRevision??'Unknown'),
       row('Prior continuity invalidated',persistence.invalidatedContinuityCount??'Unknown'),
       row('Action authority',persistence.authorityEffect??'none')
     );
     const details=node('details');
     details.append(node('summary','Returned research · untrusted specialist output'));
     details.append(node('pre',String(JSON.stringify(data.research??{},null,2))));
     results.append(details,node('p',
       'The stored record contains only the source fingerprint and pending context metadata. It does not verify the claim, establish compliance, or authorize an action.',
       'muted'));
   }catch(error){
     status.textContent='Research unavailable: '+String(error.message??'truthweaver_unavailable')+
       '. No research result or evidence receipt was invented.';
   }finally{submit.disabled=!claim.value;}
 });
}
