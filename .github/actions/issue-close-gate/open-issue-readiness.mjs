import {pathToFileURL} from 'node:url';
import {writeFile} from 'node:fs/promises';
import {latestReopenedAt, selectFreshClosureEvidence, validateClosureEvidence, parseClosureEvidence, isExpectedRepositoryHead} from './index.mjs';

const REPOSITORY='jussray/founder-control-room';
const SHA=/^[a-f0-9]{40}$/;
const PUBLIC_ERRORS=new Set(['EXACT_HEAD_AND_READ_TOKEN_REQUIRED','FCR_MAIN_CONTEXT_REQUIRED','FCR_MAIN_MOVED','GITHUB_PAGE_INVALID','GITHUB_PAGINATION_INCOMPLETE','GITHUB_ISSUE_LIST_DUPLICATE','INVALID_GITHUB_ISSUE_NUMBER']);

export function classifyOpenIssue({issue,comments,events,observedAt,head,founderLogin='jussray'}){
 if(!Number.isSafeInteger(issue?.number)||issue.number<1||issue.state!=='open'||issue.pull_request||
    !SHA.test(head??'')||!Number.isFinite(Date.parse(observedAt)))throw Error('INVALID_ISSUE_READINESS_INPUT');
 const result=(status)=>({number:issue.number,status,closureAuthorized:false});
 if(!Array.isArray(comments)||comments.some(c=>!c||typeof c!=='object')||
    !Array.isArray(events)||events.some(e=>!e||typeof e!=='object'||
     (e.event==='reopened'&&!Number.isFinite(Date.parse(e.created_at)))))return result('EVIDENCE_READ_INCOMPLETE');
 const reopenedAt=latestReopenedAt(events,new Date(Date.parse(observedAt)+1).toISOString());
 const evidence=selectFreshClosureEvidence({comments,closedAt:observedAt,reopenedAt,founderLogin});
 if(!evidence)return result('FRESH_FOUNDER_EVIDENCE_MISSING');
 if(validateClosureEvidence({body:evidence.body,authorLogin:evidence.user?.login,
  authorAssociation:evidence.author_association,founderLogin}).length)return result('FOUNDER_EVIDENCE_INVALID');
 const proof=parseClosureEvidence(evidence.body);
 if(SHA.test(proof.exactHead.toLowerCase())&&!isExpectedRepositoryHead(proof.exactHead,head))
  return result('FOUNDER_EVIDENCE_STALE_HEAD');
 // Format/authorship can be checked here. The issue's linked CI, provider,
 // browser, or other acceptance evidence still needs independent judgment.
 return result('INDEPENDENT_PROOF_REVIEW_REQUIRED');
}

export async function readOpenIssueReadiness({token,expectedHead,request=fetch,now=()=>new Date().toISOString()}){
 if(!token||!SHA.test(expectedHead??''))throw Error('EXACT_HEAD_AND_READ_TOKEN_REQUIRED');
 const base='https://api.github.com/repos/'+REPOSITORY;
 const get=async(path)=>{
  const r=await request(base+path,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),
   headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token}});
  if(!r.ok)throw Error('GITHUB_READ_FAILED_'+r.status);
  return r.json();
 };
 const readHead=async()=>(await get('/git/ref/heads/main'))?.object?.sha;
 if(await readHead()!==expectedHead)throw Error('FCR_MAIN_MOVED');
 const pages=async(path)=>{
  const rows=[];
  for(let page=1;page<=40;page++){
   const batch=await get(path+(path.includes('?')?'&':'?')+'per_page=100&page='+page);
   if(!Array.isArray(batch)||batch.length>100)throw Error('GITHUB_PAGE_INVALID');
   rows.push(...batch);
   if(batch.length<100)return rows;
  }
  throw Error('GITHUB_PAGINATION_INCOMPLETE');
 };
 const listed=await pages('/issues?state=open');
 const issues=listed.filter(x=>!x?.pull_request);
 if(new Set(issues.map(x=>x?.number)).size!==issues.length)throw Error('GITHUB_ISSUE_LIST_DUPLICATE');
 const rows=[];
 for(let i=0;i<issues.length;i+=5){
  rows.push(...await Promise.all(issues.slice(i,i+5).map(async(issue)=>{
   const number=issue?.number;
   if(!Number.isSafeInteger(number)||number<1)throw Error('INVALID_GITHUB_ISSUE_NUMBER');
   let comments=[],events=[];
   if(issue.comments!==0){
    try{
     comments=await pages(`/issues/${number}/comments`);
     if(comments.length!==issue.comments)throw Error('ISSUE_COMMENTS_CHANGED');
     if(comments.some(c=>String(c?.user?.login??'').toLowerCase()==='jussray'))
      events=await pages(`/issues/${number}/events`);
    }catch{comments=null;events=null;}
   }
   return classifyOpenIssue({issue,comments,events,observedAt:now(),head:expectedHead});
  })));
 }
 if(await readHead()!==expectedHead)throw Error('FCR_MAIN_MOVED');
 const counts=Object.fromEntries([...new Set(rows.map(x=>x.status))].map(status=>[status,rows.filter(x=>x.status===status).length]));
 return {schema:'fcr/open-issue-readiness@v1',repository:REPOSITORY,head:expectedHead,observedAt:now(),
  openIssues:rows.length,closureAuthorizedCount:0,authorizationGranted:false,counts,issues:rows};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.env.GITHUB_REPOSITORY!==REPOSITORY||process.env.GITHUB_REF!=='refs/heads/main')throw Error('FCR_MAIN_CONTEXT_REQUIRED');
  const report=await readOpenIssueReadiness({token:process.env.GH_TOKEN,expectedHead:process.env.GITHUB_SHA});
  const data=JSON.stringify(report,null,2)+'\n';
  if(process.argv[2])await writeFile(process.argv[2],data,{flag:'wx'});
  else process.stdout.write(data);
 }catch(error){console.error(PUBLIC_ERRORS.has(error?.message)?error.message:'ISSUE_READINESS_UNAVAILABLE');process.exitCode=1;}
}
