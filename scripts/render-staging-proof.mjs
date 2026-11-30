import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export async function verifyRenderStaging({url, secret, expectedSha}, {fetcher=fetch, allowLoopback=false}={}) {
  const base=new URL(url);
  const local=allowLoopback && base.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(base.hostname);
  if ((!local && base.protocol!=='https:') || base.username || base.password || base.search || base.hash || base.pathname!=='/') throw Error('Invalid runtime origin');
  if (typeof secret!=='string' || Buffer.byteLength(secret)<32 || !/^[0-9a-f]{40}$/.test(expectedSha??'')) throw Error('Invalid credentials or expected revision');
  const receipt={ready:false,expectedSha,observedSha:null,healthStatus:null,unauthorizedStatus:null,fingerprintVerified:false,aiEnabled:null,mediaEnabled:null,blockers:[]};
  const request=(path,opts={})=>fetcher(new URL(path,base),{...opts,redirect:'manual',signal:AbortSignal.timeout(10000)});
  const headers={authorization:`Bearer ${secret}`,'content-type':'application/json'};
  const fail=reason=>{receipt.blockers.push(reason);return receipt;};
  try {
    const health=await request('/health'); receipt.healthStatus=health.status;
    if(health.status!==200)return fail('health status');
    const h=await health.json(); if(h?.runtime!=='render'||h.status!=='healthy')return fail('health body');
    const denied=await request('/fingerprint',{method:'POST',body:'{}'});receipt.unauthorizedStatus=denied.status;
    if(denied.status!==401)return fail('authentication rejection');
    const status=await request('/staging',{headers});if(status.status!==200)return fail('staging status');
    const state=await status.json();if(state?.runtime!=='render')return fail('staging body');
    receipt.observedSha=/^[0-9a-f]{40}$/.test(state.sourceSha??'')?state.sourceSha:null;
    if(receipt.observedSha!==expectedSha)return fail('source revision mismatch');
    receipt.aiEnabled=state.aiEnabled===false?false:state.aiEnabled===true?true:null;
    receipt.mediaEnabled=state.mediaEnabled===false?false:state.mediaEnabled===true?true:null;
    if(receipt.aiEnabled!==false||receipt.mediaEnabled!==false)return fail('execution flags not off');
    const body=JSON.stringify({probe:'fcr-render-staging-v1'});
    const response=await request('/fingerprint',{method:'POST',headers,body});if(response.status!==200)return fail('fingerprint status');
    const result=await response.json();receipt.fingerprintVerified=result?.runtime==='render'&&result.fingerprint===createHash('sha256').update(body).digest('hex');
    if(!receipt.fingerprintVerified)return fail('fingerprint mismatch');
    receipt.ready=true;return receipt;
  }catch{return fail('runtime request failed');}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{const receipt=await verifyRenderStaging({url:process.env.RENDER_RUNTIME_URL,secret:process.env.RUNTIME_SECRET,expectedSha:process.env.EXPECTED_SOURCE_SHA});console.log(JSON.stringify(receipt,null,2));if(!receipt.ready)process.exitCode=1;}
  catch{console.error('Invalid staging configuration');process.exitCode=1;}
}
