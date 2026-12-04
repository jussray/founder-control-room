
/** Founder-only SEO & evidence intelligence; no outward site mutation. */
import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {requireFounder} from '../middleware/requireFounder.js';
import {getGscAccessToken,readGscSnapshot,GscReadError} from '../../lib/searchConsoleRead.js';
import {reviewEvidence,ReviewError} from '../../lib/evidenceGatewayReview.js';
import {requestTruthWeaverResearch} from '../../lib/truthWeaverSpecialist.js';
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

// Founder-only, consented legal research; never grants action authority.
intelligenceRouter.post('/legal-research',legalResearchLimit,async (req,res)=>{
 res.set('Cache-Control','no-store');
 const result=await requestTruthWeaverResearch(req.body,process.env.TRUTHWEAVER_FCR_SERVICE_TOKEN);
 return res.status(result.status).json(result.body);
});
