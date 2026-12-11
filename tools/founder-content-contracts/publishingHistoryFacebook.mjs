import {collectPublishingHistory} from './publishingHistory.mjs';

const NUM=/^[0-9]{1,24}$/;
const OWNER=/^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,239}$/;
const VERSION=/^v[0-9]{1,2}\.[0-9]{1,2}$/;
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const same=(a,b)=>['owner','provider','platform','account'].every(k=>a?.[k]===b[k]);

/** Server/operator-owned binding. Caller must independently authorize the
 * owner and Page before invocation; a request body must never supply this binding.
 * This module does not activate credentials or grant account access. */
export async function scanFacebookPageHistory({binding,scope,from,to,maxPages=10,fetchImpl=fetch,now=()=>new Date()}){
 binding=Object.freeze({owner:binding?.owner,pageId:binding?.pageId,apiVersion:binding?.apiVersion,accessToken:binding?.accessToken});
 if(!binding||typeof binding.owner!=='string'||!OWNER.test(binding.owner)||typeof binding.pageId!=='string'||!NUM.test(binding.pageId)||typeof binding.apiVersion!=='string'||!VERSION.test(binding.apiVersion)||typeof binding.accessToken!=='string'||!binding.accessToken.trim())throw Error('Facebook history binding unavailable');
 const exact={owner:binding.owner,provider:'facebook',platform:'facebook',account:binding.pageId};
 if(!same(scope,exact))throw Error('Facebook history scope not authorized');
 const base='https://graph.facebook.com/'+binding.apiVersion;
 const headers={Authorization:'Bearer '+binding.accessToken,Accept:'application/json'};
 async function read(path,params,signal){
  signal.throwIfAborted();
  const url=new URL(base+path);url.search=new URLSearchParams(params).toString();
  const response=await fetchImpl(url.toString(),{method:'GET',headers,redirect:'error',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
  if(!response.ok)throw Error('provider read unavailable');
  const body=await response.json();
  if(!obj(body)||Object.hasOwn(body,'error'))throw Error('provider response invalid');
  return body;
 }
 let identified=false;
 return collectPublishingHistory({scope:exact,from,to,maxPages,readPage:async({scope:requested,from:start,to:end,cursor,signal})=>{
  if(!same(requested,exact))throw Error('scope mismatch');
  if(!identified){
   const actor=await read('/me',{fields:'id'},signal);
   if(actor.id!==binding.pageId)throw Error('Page identity mismatch');
   identified=true;
  }
  const params={fields:'id,from,created_time,message',since:String(Math.floor(Date.parse(start)/1000)),until:String(Math.ceil(Date.parse(end)/1000)),limit:'100'};
  if(cursor!==null)params.after=cursor;
  const page=await read('/'+binding.pageId+'/published_posts',params,signal);
  if(!Array.isArray(page.data)||page.data.length>100)throw Error('page invalid');
  if(page.paging!==undefined&&!obj(page.paging))throw Error('paging invalid');
  let nextCursor=null;
  if(page.paging&&Object.hasOwn(page.paging,'next')){
   if(typeof page.paging.next!=='string'||!page.paging.next||typeof page.paging.cursors?.after!=='string'||!page.paging.cursors.after)throw Error('continuation invalid');
   // Never follow a provider-supplied URL, which may contain credentials.
   nextCursor=page.paging.cursors.after;
  }
  const observedAt=now().toISOString();
  const records=[];
  for(const row of page.data){
   if(!obj(row)||typeof row.id!=='string'||!new RegExp('^'+binding.pageId+'_[0-9]{1,30}$').test(row.id)||row.from?.id!==binding.pageId||typeof row.created_time!=='string'||!Number.isFinite(Date.parse(row.created_time))||(row.message!==undefined&&typeof row.message!=='string'))throw Error('record invalid or foreign');
   const publishedAt=new Date(row.created_time).toISOString();
   // Graph bounds are second-granular. Enforce our own half-open window.
   if(publishedAt<start||publishedAt>=end)continue;
   records.push({scope:exact,externalId:row.id,publishedAt,observedAt,evidenceRef:'facebook/published_posts/'+row.id,text:row.message??''});
  }
  return {scope:exact,from:start,to:end,records,nextCursor};
 }});
}
