import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { verifyWindow, ZERO_HASH } from '../../src/awareness/envelope.mjs';
import { validateWindowRequest } from '../../src/awareness/read-window.mjs';
const digest=b=>createHash('sha256').update(b).digest('hex');
const stable=(v,cmp)=>Array.isArray(v)?v.map(x=>stable(x,cmp)):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort(cmp).map(k=>[k,stable(v[k],cmp)])):v;
const receiptHash=v=>digest(JSON.stringify(stable(v,(a,b)=>a.localeCompare(b))));
const canonical=v=>Buffer.from(JSON.stringify(stable(v)),'utf8');
function need(ok,message){if(!ok)throw Error(message);}
function unpack(value,scope,request,keys){
  need(!value?.error&&!value?.result?.isError,'MCP call failed');
  const x=value?.result?.structuredContent??value;
  const d=x?.data,r=x?.receipt,g=x?.governanceBoundary;
  need(r?.contract==='founder-control-room/external-mcp-receipt@v1'&&r.toolName==='fcr_events'&&r.projectSlug===scope.project&&typeof r.id==='string'&&r.id.length>0,'missing call receipt');
  need(g?.executionAllowed===false&&g.mutationAuthority===false&&g.founderApprovalGranted===false,'authority boundary missing');
  need(r.requestHash===receiptHash({projectId:scope.project,...request})&&r.resultHash===receiptHash(d),'call receipt hash mismatch');
  need(d?.contract==='fcr/awareness-read@1'&&d.authorizesExecution===false&&d.since===request.since&&d.through===request.through&&d.limit===request.limit,'window identity mismatch');
  need(typeof d.windowBase64==='string'&&d.windowBase64.length<=1500000,'invalid encoded window');
  const bytes=Buffer.from(d.windowBase64,'base64');
  need(bytes.toString('base64')===d.windowBase64&&digest(bytes)===d.windowSha256,'invalid byte digest');
  const window=JSON.parse(bytes.toString('utf8'));
  need(canonical(window).equals(bytes),'noncanonical window');
  need(window.contract==='fcr/awareness-window@1'&&window.through===request.through&&['project','repository','environment'].every(k=>window.scope?.[k]===scope[k]),'scope mismatch');
  need(window.anchor?.sequence==='0'&&window.anchor.hash===ZERO_HASH,'genesis anchor mismatch');
  need(Array.isArray(window.entries)&&window.entries.length===Number(BigInt(request.through))&&d.count===window.entries.length,'incomplete or empty window');
  const end=verifyWindow(window.entries,window.anchor,scope,keys);
  need(end.sequence===request.through&&end.hash===window.end?.hash&&end.sequence===window.end?.sequence&&end.hash===d.end?.hash&&end.sequence===d.end?.sequence,'window chain mismatch');
  return {bytes,id:r.id,hash:d.windowSha256,count:d.count,end};
}
// The two exported files are NOT proof of two providers. Independent server-side
// OAuth client identity, provider mapping, replay and runtime receipts are separate.
export function compareWindows({a,b,scope,request,ledgerKeyId,ledgerPublicKey}){
  const fixed=validateWindowRequest(request);
  need(fixed.since==='0','Gate 1 comparison requires a nonempty genesis window');
  const keys={ledgerKeyId,ledgerPublicKey};
  const left=unpack(a,scope,fixed,keys),right=unpack(b,scope,fixed,keys);
  need(left.id!==right.id,'same call receipt reused');
  need(left.bytes.equals(right.bytes),'canonical window bytes differ');
  return {status:'COMPARISON_PASS',windowSha256:left.hash,count:left.count,end:left.end,receiptIds:[left.id,right.id],providerIndependence:'NOT_VERIFIED',gate1Passed:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [a,b,config]=process.argv.slice(2);
    need(a&&b&&config,'usage: node scripts/awareness/gate1-compare.mjs a.json b.json expected.json');
    const read=p=>{need(statSync(p).size<=2000000,'input too large');return JSON.parse(readFileSync(p,'utf8'));};
    console.log(JSON.stringify(compareWindows({...read(config),a:read(a),b:read(b)}),null,2));
  }catch{console.error('Gate 1 comparison failed; no provider or gate pass');process.exitCode=1;}
}
