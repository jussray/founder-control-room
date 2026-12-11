import {collectPublishingHistory} from './publishingHistory.mjs';
const ID=/^[0-9]{1,19}$/;
const OWNER=/^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,239}$/;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const same=(a,b)=>['owner','provider','platform','account'].every(k=>a?.[k]===b[k]);

// Explicitly authorized user token only. No automatic retries or writes.
// Budget approval is separate from scope authorization.
export async function scanXHistory({binding,scope,from,to,maxPages=10,fetchImpl=fetch,now=()=>new Date()}){
 binding=Object.freeze({owner:binding?.owner,userId:binding?.userId,accessToken:binding?.accessToken,readBudgetApproved:binding?.readBudgetApproved});
 if(!binding||typeof binding.owner!=='string'||!OWNER.test(binding.owner)||typeof binding.userId!=='string'||!ID.test(binding.userId)||typeof binding.accessToken!=='string'||!binding.accessToken.trim()||binding.readBudgetApproved!==true)throw Error('X history binding or read budget unavailable');
 const exact={owner:binding.owner,provider:'x',platform:'x',account:binding.userId};
 if(!same(scope,exact))throw Error('X history scope not authorized');
 if(!Number.isInteger(maxPages)||maxPages<1||maxPages>10)throw Error('invalid scan bounds');
 const headers={Authorization:'Bearer '+binding.accessToken,Accept:'application/json'};
 async function read(path,params={},signal){
  signal.throwIfAborted();
  const url=new URL('https://api.x.com'+path);url.search=new URLSearchParams(params).toString();
  const res=await fetchImpl(url.toString(),{method:'GET',headers,redirect:'error',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
  if(!res.ok)throw Error('provider read unavailable');
  const body=await res.json();
  if(!object(body)||(Object.hasOwn(body,'errors')&&(!Array.isArray(body.errors)||body.errors.length)))throw Error('provider response invalid');
  return body;
 }
 let identified=false;
 return collectPublishingHistory({scope:exact,from,to,maxPages,readPage:async({scope:requested,from:start,to:end,cursor,signal})=>{
  if(!same(requested,exact))throw Error('scope mismatch');
  if(!identified){
   const actor=await read('/2/users/me',{},signal);
   if(actor.data?.id!==binding.userId)throw Error('account mismatch');
   identified=true;
  }
  const params={start_time:start,end_time:end,max_results:'100',exclude:'retweets','post.fields':'created_at,text,note_post',expansions:'author_id'};
  if(cursor!==null)params.pagination_token=cursor;
  const page=await read('/2/users/'+binding.userId+'/tweets',params,signal);
  if(!object(page.meta)||!Number.isInteger(page.meta.result_count)||page.meta.result_count<0||page.meta.result_count>100)throw Error('invalid page count');
  const rows=page.data===undefined&&page.meta.result_count===0?[]:page.data;
  if(!Array.isArray(rows)||rows.length!==page.meta.result_count)throw Error('invalid page data');
  const next=Object.hasOwn(page.meta,'next_token')?page.meta.next_token:null;
  if(Object.hasOwn(page.meta,'next_token')&&(typeof next!=='string'||!next||next.length>4096))throw Error('invalid continuation');
  const observedAt=now().toISOString(),records=[];
  for(const row of rows){
   if(!object(row)||typeof row.id!=='string'||!ID.test(row.id)||row.author_id!==binding.userId||typeof row.created_at!=='string'||!Number.isFinite(Date.parse(row.created_at))||typeof row.text!=='string')throw Error('foreign or invalid record');
   if(row.note_post!==undefined&&(!object(row.note_post)||typeof row.note_post.text!=='string'))throw Error('invalid long text');
   const publishedAt=new Date(row.created_at).toISOString();
   if(publishedAt<start||publishedAt>=end)continue;
   records.push({scope:exact,externalId:row.id,publishedAt,observedAt,evidenceRef:'x/user-posts/'+row.id,text:row.note_post?.text??row.text});
  }
  return {scope:exact,from:start,to:end,records,nextCursor:next};
 }});
}
