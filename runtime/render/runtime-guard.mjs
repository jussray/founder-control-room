import {reserveIdentity,recordOutcome} from './budget.mjs';
const enc=new TextEncoder();
const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));
async function authorized(header,secret){const [a,b]=await Promise.all([hash(header||''),hash(`Bearer ${secret}`)]);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;}
const goodSecret=s=>typeof s==='string'&&enc.encode(s).length>=32;
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function createGuardWorker({secret,db,limit}={}){
 if(!goodSecret(secret))throw Error('Guard secret missing');
 return async req=>{
  if(!await authorized(req.headers.get('authorization'),secret))return new Response(null,{status:401});
  const path=new URL(req.url).pathname;
  if(path==='/ready'){
   if(req.method!=='GET')return new Response(null,{status:405});
   try{
    if(!db||typeof db.prepare!=='function'||typeof limit!=='string'||! /^(?:[1-9][0-9]{0,2}|1000)$/.test(limit))throw Error('Guard configuration invalid');
    await db.prepare('SELECT id,project,utc_day,status,created_at,updated_at,input_tokens,output_tokens FROM render_ai_attempts WHERE 0').bind().first();
    return Response.json({ready:true,scope:'guard-ledger-read-only'},{headers:{'cache-control':'no-store'}});
   }catch{return new Response(null,{status:503,headers:{'cache-control':'no-store'}});}
  }
  if(!['/reserve','/outcome'].includes(path))return new Response(null,{status:404});
  if(req.method!=='POST')return new Response(null,{status:405});
  try{
   const reader=req.body?.getReader();if(!reader)return new Response(null,{status:400});let size=0;const parts=[];
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();return new Response(null,{status:413});}parts.push(value);}
   const body=new Uint8Array(size);let offset=0;for(const p of parts){body.set(p,offset);offset+=p.length;}const x=JSON.parse(new TextDecoder().decode(body));
   if(path==='/reserve'){
    if(!exact(x,['id','project']))return new Response(null,{status:400});
    try{await reserveIdentity(db,x,limit);return Response.json({reserved:true});}catch(e){if(e.message==='Duplicate request or daily AI call limit reached')return new Response(null,{status:429});throw e;}
   }
   if(!exact(x,['id','status','usage'])||typeof x.id!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(x.id))return new Response(null,{status:400});
   const row=await recordOutcome(db,x.id,x.status,x.usage);return row?Response.json({recorded:true}):new Response(null,{status:409});
  }catch{return new Response(null,{status:503});}
 };
}
export function createGuard({url,secret,fetcher=fetch}={}){
 const base=new URL(url);if(base.protocol!=='https:'||base.username||base.password||!goodSecret(secret))throw Error('Invalid guard configuration');
 async function request(path,data){return fetcher(new URL(path,base),{method:'POST',headers:{authorization:`Bearer ${secret}`,'content-type':'application/json'},body:JSON.stringify(data),redirect:'error',signal:AbortSignal.timeout(5000)});}
 return {async ready(){const r=await fetcher(new URL('/ready',base),{method:'GET',headers:{authorization:`Bearer ${secret}`},redirect:'error',signal:AbortSignal.timeout(5000)});if(r.status!==200)throw Error('Guard readiness unavailable');const x=await r.json();if(!exact(x,['ready','scope'])||x.ready!==true||x.scope!=='guard-ledger-read-only')throw Error('Guard readiness invalid');return true;},async reserve(job){const r=await request('/reserve',{id:job.id,project:job.project});if(r.status===429)return false;if(!r.ok||(await r.json()).reserved!==true)throw Error('Guard unavailable');return true;},async outcome(job,status,usage){const r=await request('/outcome',{id:job.id,status,usage});if(!r.ok||(await r.json()).recorded!==true)throw Error('Guard outcome unavailable');}};
}
