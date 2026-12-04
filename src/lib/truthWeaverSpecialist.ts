const endpoint = 'https://truthweaver.jussco.company/api/internal/legal-research';
const allowed = new Set(['project','question','place','eventDate','asOfDate','shareWithModel']);
const states = new Set(['VERIFIED_SOURCES','PARTIAL','JURISDICTION UNKNOWN','LIVE_RETRIEVAL_UNAVAILABLE']);
function record(value: unknown): Record<string,unknown> | null {
  return value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : null;
}
function deny(status:number,error:string) {
  return {status,body:{error,authority:'advisory-only',mutationAuthorized:false}};
}
function bounded(value:unknown,min:number,max:number):value is string {
  return typeof value==='string' && value.trim().length>=min && value.length<=max;
}
function validIsoDate(value:unknown):boolean {
  if(typeof value!=='string'||!/^\\d{4}-\\d{2}-\\d{2}$/.test(value))return false;
  const parsed=new Date(value+'T00:00:00.000Z');
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
}
async function boundedResponse(response:Response):Promise<unknown> {
  const reader=response.body?.getReader();
  if(!reader) throw new Error('empty');
  const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:false});
  let bytes=0,raw='';
  try {
    for(;;){
      const {done,value}=await reader.read();
      if(done) break;
      bytes+=value.byteLength;
      if(bytes>524288) throw new Error('oversize');
      raw+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(raw+decoder.decode());
  } finally {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
// The source marker is a reported research observation, not a compliance attestation.
function minimizeLegalReceipt(project:string,research:Record<string,unknown>) {
  const marker=record(research.continuity);
  if(!marker || marker.schema!=='truth-weaver.continuity.v1' || marker.authority!=='EVIDENCE_ONLY' ||
     marker.authorizing!==false || typeof marker.fingerprint!=='string' || !/^[a-f0-9]{64}$/.test(marker.fingerprint) || /^0+$/.test(marker.fingerprint) ||
     typeof marker.freshness!=='string' || !['FRESH','STALE','UNBOUND'].includes(marker.freshness) ||
     typeof marker.createdAt!=='string' || typeof research.generatedAt!=='string') return null;
  const timestamp=Date.parse(marker.createdAt);
  const generated=Date.parse(research.generatedAt);
  if(!Number.isFinite(timestamp)||!Number.isFinite(generated)||timestamp<=0||new Date(timestamp).toISOString()!==marker.createdAt ||
     new Date(generated).toISOString()!==research.generatedAt || timestamp>generated || generated>Date.now()+60000) return null;
  return {schema:'juss/legal-evidence-receipt@v1',project,source:'truth-weaver',researchStatus:research.researchStatus,
    fingerprint:marker.fingerprint,freshness:marker.freshness,observedAt:marker.createdAt,authorizing:false,complianceVerified:false};
}
export async function requestTruthWeaverResearch(input:unknown,token:string|undefined,fetcher:typeof fetch=fetch):Promise<{status:number;body:unknown}> {
  const p=record(input);
  if(!p || Object.keys(p).some(k=>!allowed.has(k)) || p.shareWithModel!==true ||
     typeof p.project!=='string' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(p.project) ||
     !bounded(p.question,3,1200) || !bounded(p.place,2,220) ||
     (p.eventDate!==undefined&&!validIsoDate(p.eventDate)) ||
     (p.asOfDate!==undefined&&!validIsoDate(p.asOfDate))) return deny(400,'invalid_input_or_consent');
  if(!token || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) return deny(503,'truthweaver_not_configured');
  try {
    const response=await fetcher(endpoint,{method:'POST',redirect:'error',cache:'no-store',
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      signal:AbortSignal.timeout(45000),
      body:JSON.stringify({...p,schema:'juss/truthweaver-research-request@v1'})});
    if(!response.ok) return deny(502,'truthweaver_unavailable');
    const result=record(await boundedResponse(response));
    const research=record(result?.research);
    if(!result || result.schema!=='juss/truthweaver-research-response@v1' || result.project!==p.project ||
       result.authority!=='advisory-only' || result.mutationAuthorized!==false ||
       !research || typeof research.researchStatus!=='string' || !states.has(research.researchStatus) ||
       record(research.authority)?.status!=='NON-AUTHORIZING') return deny(502,'invalid_specialist_response');
    const evidenceReceipt=minimizeLegalReceipt(p.project,research);
    if(!evidenceReceipt) return deny(502,'invalid_specialist_continuity');
    return {status:200,body:{...result,evidenceReceipt}};
  } catch { return deny(502,'truthweaver_unavailable'); }
}
