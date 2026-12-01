import {executeOnRender} from './render-adapter.mjs';
export async function runStagingSmoke(env,{allowLoopback=false,fetcher=fetch}={}){
 const base=new URL(env.RENDER_RUNTIME_URL);const local=allowLoopback&&base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname);
 if((base.protocol!=='https:'&&!local)||base.username||base.password||base.search||base.hash)throw Error('Runtime requires HTTPS without URL credentials, query or fragment');
 const secret=env.RUNTIME_SECRET;if(typeof secret!=='string'||new TextEncoder().encode(secret).length<32)throw Error('Missing or invalid runtime secret');
 const expected=env.EXPECTED_SOURCE_SHA;if(typeof expected!=='string'||! /^[0-9a-f]{40}$/.test(expected))throw Error('Invalid expected source SHA');
 const requirement=env.REQUIRE_GUARD_READY;if(requirement!==undefined&&requirement!=='true'&&requirement!=='false')throw Error('Invalid guard readiness requirement');
 const requireGuard=requirement==='true';
 const result={sourceSha:null,expectedSourceSha:expected,scope:requireGuard?'runtime-and-guard-read-only':'runtime-http-only',guardVerified:requireGuard?false:null,ready:false,healthStatus:null,unauthorizedStatus:null,aiEnabled:null,mediaEnabled:null,fingerprintVerified:false,blockers:[]};
 const request=(path,options={})=>fetcher(new URL(path,base),{...options,redirect:'manual',signal:AbortSignal.timeout(10000)});
 try{
  const health=await request('/health');result.healthStatus=health.status;if(health.status!==200){result.blockers.push('health HTTP status');return result;}const body=await health.json();if(body?.runtime!=='render'||body.status!=='healthy'){result.blockers.push('invalid health response');return result;}
  const denied=await request('/fingerprint',{method:'POST',body:'{}'});result.unauthorizedStatus=denied.status;if(denied.status!==401){result.blockers.push('authentication rejection not observed');return result;}
  const state=await request('/staging',{headers:{authorization:`Bearer ${secret}`}});if(state.status!==200){result.blockers.push('staging status unavailable');return result;}const flags=await state.json();if(flags?.runtime!=='render'||typeof flags.aiEnabled!=='boolean'||typeof flags.mediaEnabled!=='boolean'){result.blockers.push('invalid staging flags');return result;}
  result.sourceSha=typeof flags.sourceSha==='string'?flags.sourceSha:null;if(result.sourceSha!==expected){result.blockers.push('source revision mismatch');return result;}
  result.aiEnabled=flags.aiEnabled;result.mediaEnabled=flags.mediaEnabled;if(flags.aiEnabled||flags.mediaEnabled){result.blockers.push('execution lanes enabled');return result;}
  if(requireGuard){const guard=await request('/guard-ready',{headers:{authorization:`Bearer ${secret}`}});if(guard.status!==200){result.blockers.push('guard readiness unavailable');return result;}const proof=await guard.json();if(proof?.runtime!=='render'||proof.sourceSha!==expected||proof.ready!==true||proof.scope!=='guard-ledger-read-only'){result.blockers.push('invalid guard readiness proof');return result;}result.guardVerified=true;}
  await executeOnRender({probe:'render-staging-v1'},env,{allowLoopback,fetcher,timeoutMs:10000});result.fingerprintVerified=true;result.ready=true;return result;
 }catch{result.blockers.push('runtime probe failed');return result;}
}
