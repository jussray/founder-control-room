
/** Founder-only SEO & evidence intelligence; no outward site mutation. */
import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {requireFounder} from '../middleware/requireFounder.js';
import {getGscAccessToken,readGscSnapshot,GscReadError} from '../../lib/searchConsoleRead.js';
import {reviewEvidence,ReviewError} from '../../lib/evidenceGatewayReview.js';
import {requestTruthWeaverResearch} from '../../lib/truthWeaverSpecialist.js';
import {supabase} from '../../lib/supabaseClient.js';
export const intelligenceRouter=Router();
intelligenceRouter.use(requireFounder);
const readLimit=rateLimit({windowMs:60_000,limit:12,standardHeaders:true,
  legacyHeaders:false,message:{error:'monitoring_rate_limited'}});
const aiLimit=rateLimit({windowMs:60_000,limit:5,standardHeaders:true,
  legacyHeaders:false,message:{error:'review_rate_limited'}});
// Preserve the same strict per-minute cap for specialist research without
// allowing unrelated review requests to exhaust the specialist's budget.
const legalResearchLimit=rateLimit({windowMs:60_000,limit:5,standardHeaders:true,
  legacyHeaders:false,message:{error:'legal_research_rate_limited'}});
const cached=new Map<'fcr'|'jussco',{expires:number;payload:unknown}>();
intelligenceRouter.get('/seo',readLimit,async (req,res)=>{
 res.set('Cache-Control','private, no-store');
 const requested=req.query.site;
 const site=requested===undefined||requested==='fcr'?'fcr':
   requested==='jussco'?'jussco':null;
 if(site===null)return res.status(400).json({state:'blocked',error:'invalid_site_selection'});
 if(!process.env.FCR_GSC_OAUTH_JSON)return res.status(503).json({
   state:'not_configured',error:'search_console_connection_required',
   detail:'Configure server-held Google OAuth refresh credentials with webmasters.readonly and property access.'});
 try{
   const cacheKey=site === 'jussco'?'jussco':'fcr';
   const prior=cached.get(cacheKey);
   if(prior&&prior.expires>Date.now())return res.json(prior.payload);
   const token=await getGscAccessToken(process.env.FCR_GSC_OAUTH_JSON);
   const payload=await readGscSnapshot({token,site:cacheKey});
   cached.set(cacheKey,{expires:Date.now()+15*60_000,payload});
   return res.json(payload);
 }catch(e){
   const reason=e instanceof GscReadError?e.reason:'provider_unavailable';
   const status=reason==='not_configured'?503:reason==='provider_access_denied'?403:
     reason==='provider_quota_exceeded'?429:502;
   return res.status(status).json({state:'unavailable',error:reason});
 }
});
intelligenceRouter.post('/review',aiLimit,async (req,res)=>{
 res.set('Cache-Control','no-store');
 if(!req.body||typeof req.body!=='object'||Array.isArray(req.body))return res.status(400).json({state:'blocked',error:'explicit_model_consent_required'});
 const {shareEvidenceWithModel,...claimEvidence}=req.body as Record<string,unknown>;
 if(shareEvidenceWithModel!==true)return res.status(400).json({state:'blocked',error:'explicit_model_consent_required'});
 const options={
   accountId:process.env.CF_ACCOUNT_ID??'',
   gatewayId:process.env.FCR_EVIDENCE_GATEWAY_ID??'',
   providerToken:process.env.OPENAI_API_KEY??'',
   gatewayToken:process.env.FCR_EVIDENCE_GATEWAY_TOKEN,
   model:process.env.FCR_EVIDENCE_MODEL??'gpt-4.1-mini',
 };
 // Gateway call cannot proceed unless FCR's own explicit, non-Truth-Weaver
 // gateway is configured; never fall back to an unrelated brand's gateway.
 if(!options.gatewayId||options.gatewayId==='truth-weaver-evidence'||!options.providerToken||!options.gatewayToken)
   return res.status(503).json({state:'not_configured',error:'fcr_gateway_not_configured'});
 try{
   const result=await reviewEvidence(claimEvidence,options);
   return res.json(result);
 }catch(e){
   const reason=e instanceof ReviewError?e.reason:'gateway_unavailable';
   const status=reason==='invalid_input'?400:reason==='not_configured'?503:
     reason==='gateway_rate_limited'?429:502;
   return res.status(status).json({state:'unavailable',error:reason});
 }
});

// Founder-only, consented legal research. A successful specialist response is
// attached to the selected claim as pending context evidence; it cannot verify truth.
intelligenceRouter.post('/legal-research',legalResearchLimit,async (req,res)=>{
 res.set('Cache-Control','no-store');
 const input=req.body&&typeof req.body==='object'&&!Array.isArray(req.body)
   ?req.body as Record<string,unknown>:null;
 if(!input)return res.status(400).json({state:'blocked',error:'invalid_input'});
 const {claimId,...researchInput}=input;
 if(researchInput.shareWithModel!==true)return res.status(400).json({state:'blocked',error:'explicit_model_consent_required'});
 if(typeof claimId!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(claimId))
   return res.status(400).json({state:'blocked',error:'invalid_claim_scope'});
 const projectSlug=typeof researchInput.project==='string'?researchInput.project.trim():'';
 if(!/^[a-z0-9][a-z0-9-]{0,79}$/.test(projectSlug))
   return res.status(400).json({state:'blocked',error:'invalid_project_scope'});
 try{
   const [projectResult,claimResult]=await Promise.all([
     supabase.from('projects').select('id,slug').eq('slug',projectSlug).maybeSingle(),
     supabase.from('truth_claims').select('id,project_id,revision').eq('id',claimId).maybeSingle(),
   ]);
   if(projectResult.error||claimResult.error)
     return res.status(503).json({state:'unavailable',error:'truth_scope_unavailable'});
   const project=projectResult.data as {id:string;slug:string}|null;
   const claim=claimResult.data as {id:string;project_id:string;revision:number}|null;
   if(!project)return res.status(404).json({state:'blocked',error:'project_not_found'});
   if(!claim||claim.project_id!==project.id)
     return res.status(404).json({state:'blocked',error:'claim_project_scope_mismatch'});

   const workerToken=req.app?.locals?.truthWeaverServiceToken;
   const serviceToken=typeof workerToken==='string'?workerToken:process.env.TRUTHWEAVER_FCR_SERVICE_TOKEN;
   const result=await requestTruthWeaverResearch(researchInput,serviceToken);
   if(result.status!==200)return res.status(result.status).json(result.body);
   const body=result.body&&typeof result.body==='object'&&!Array.isArray(result.body)
     ?result.body as Record<string,unknown>:null;
   const receipt=body?.evidenceReceipt&&typeof body.evidenceReceipt==='object'&&!Array.isArray(body.evidenceReceipt)
     ?body.evidenceReceipt as Record<string,unknown>:null;
   const fingerprint=receipt?.fingerprint;
   const researchStatus=receipt?.researchStatus;
   const freshness=receipt?.freshness;
   const observedAt=receipt?.observedAt;
   const validResearchStatuses=['VERIFIED_SOURCES','PARTIAL','JURISDICTION UNKNOWN','LIVE_RETRIEVAL_UNAVAILABLE'];
   const validFreshness=['FRESH','STALE','UNBOUND'];
   const observedTime=typeof observedAt==='string'?Date.parse(observedAt):NaN;
   if(!body||!receipt||receipt.schema!=='juss/legal-evidence-receipt@v1'||
      receipt.project!==projectSlug||typeof fingerprint!=='string'||! /^[a-f0-9]{64}$/.test(fingerprint)||
      !validResearchStatuses.includes(String(researchStatus))||!validFreshness.includes(String(freshness))||
      !Number.isFinite(observedTime)||new Date(observedTime).toISOString()!==observedAt||
      receipt.authorizing!==false||receipt.complianceVerified!==false)
     return res.status(502).json({state:'unavailable',error:'invalid_legal_evidence_receipt'});
   const detailsRef='truthweaver://sha256/'+fingerprint+
     '?status='+encodeURIComponent(String(researchStatus))+
     '&freshness='+encodeURIComponent(String(freshness))+
     '&observedAt='+encodeURIComponent(String(observedAt))+
     '&claimRevision='+encodeURIComponent(String(claim.revision+1));

   // Reuse the existing atomic Truth Console evidence transition. Persist only
   // the minimized receipt metadata; raw research and the user's question stay transient.
   const {data:attached,error:attachError}=await supabase.rpc('truth_console_attach_evidence_if_revision',{
     p_claim_id:claimId,
     p_expected_revision:claim.revision,
     p_kind:'legal_research_receipt',
     p_status:'pending',
     p_relation:'context',
     p_provider:'legal',
     p_details_ref:detailsRef,
   });
   const attachment=attached&&typeof attached==='object'&&!Array.isArray(attached)
     ?attached as Record<string,unknown>:null;
   const evidence=attachment?.evidence&&typeof attachment.evidence==='object'&&!Array.isArray(attachment.evidence)
     ?attachment.evidence as Record<string,unknown>:null;
   const attachedClaim=attachment?.claim&&typeof attachment.claim==='object'&&!Array.isArray(attachment.claim)
     ?attachment.claim as Record<string,unknown>:null;
   const invalidated=Array.isArray(attachment?.invalidatedContinuity)?attachment.invalidatedContinuity:[];
   if(attachError&&String((attachError as {message?:unknown}).message??'').includes('truth_claim_revision_mismatch'))
     return res.status(409).json({state:'blocked',error:'claim_changed_during_research',authorityEffect:'none'});
   if(attachError||!evidence||typeof evidence.id!=='string'||evidence.provider!=='legal'||
      evidence.status!=='pending'||attachment?.authorityEffect!=='none'){
     return res.status(200).json({...body,persistenceReceipt:{
       schema:'fcr/legal-research-persistence@v1',state:'blocked',
       error:'legal_evidence_persistence_unavailable',authorityEffect:'none',
     }});
   }
   return res.status(200).json({...body,persistenceReceipt:{
     schema:'fcr/legal-research-persistence@v1',state:'persisted',
     project:project.slug,claimId,evidenceId:evidence.id,evidenceProvider:'legal',
     evidenceStatus:'pending',claimRevision:attachedClaim?.revision??null,
     invalidatedContinuityCount:invalidated.length,authorityEffect:'none',
   }});
 }catch{
   return res.status(503).json({state:'unavailable',error:'truthweaver_integration_unavailable'});
 }
});
