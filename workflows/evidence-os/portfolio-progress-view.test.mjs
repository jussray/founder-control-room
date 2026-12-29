import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../../public/control-room/five-screen-shell.js',import.meta.url),'utf8');
const snippet=source.slice(source.indexOf('function mountPortfolioProgress('),source.indexOf('function mountOperationsDashboard('));
const node=tag=>({tag,children:[],isConnected:true,textContent:'',attributes:{},append(...n){this.children.push(...n)},setAttribute(k,v){this.attributes[k]=v},replaceChildren(){this.children=[]},addEventListener(){}});
const strings=n=>[n.textContent,...n.children.flatMap(strings)].join(' ');
const nodes=n=>[n,...n.children.flatMap(nodes)];
async function render(data){const mount=node('root');let calls=0;runInNewContext(snippet+'\nmountPortfolioProgress(mount);',{document:{createElement:node},mount,apiJson:async path=>{assert.equal(path,'/dashboard/portfolio-progress');calls++;if(data instanceof Error)throw data;return data;}});await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,1);return mount;}
const good={schema:'fcr/portfolio-progress@2',scope:'verification_enabled_registered_github_repositories',registered:3,completePortfolioInventory:false,releaseAuthority:false,observedAt:'2026-12-26T05:00:00Z',audit:{state:'observed',freshRecorded:2,activeScanObserved:1,activeScanPassed:1,activeScanAttention:0,activeScanPendingFinalization:0,authenticatedPackets:1,packetWarning:1,packetFailed:0,unknown:1,skipped:null,receiptReadComplete:true},exactMainCi:{state:'unknown'},deployment:{state:'unknown'},runtime:{state:'unknown'}};
test('actual mounted progress uses evidence-bound registered count and separates CI/runtime',async()=>{const out=await render(good);const bar=nodes(out).find(x=>x.tag==='progress');assert.equal(bar.max,3);assert.equal(bar.value,2);assert.match(strings(out),/full portfolio inventory is not established/);assert.match(strings(out),/Exact-main CI: Unknown/);assert.match(strings(out),/Launch readiness: Not established/);assert.match(strings(out),/Authenticated inbound repo_ping packets: 1/);assert.match(strings(out),/self-reported, not independent scans/);assert.doesNotMatch(strings(out),/signature-verified scan/);});
test('invalid/unavailable data and zero denominator show no fabricated progress',async()=>{for(const data of [new Error('private detail'),{...good,audit:{...good.audit,freshRecorded:3}},{...good,registered:0,audit:{...good.audit,freshRecorded:0,activeScanObserved:0,activeScanPassed:0,activeScanAttention:0,activeScanPendingFinalization:0,authenticatedPackets:0,packetWarning:0,packetFailed:0,unknown:0}}]){const out=await render(data);assert.equal(nodes(out).some(x=>x.tag==='progress'),false);assert.doesNotMatch(strings(out),/private detail|100%/);assert.match(strings(out),/Verified runtime: Unknown/);}});
test('progress mounted in successful and unavailable Home render paths',()=>{assert.equal((source.match(/mountPortfolioProgress\(dashboard\)/g)||[]).length,2);});

// Exercise the actual exact-head cockpit progress renderer without network,
// browser credentials, or synthetic production evidence.
const cockpit=readFileSync(new URL('../../public/control-room/exact-head/app.js',import.meta.url),'utf8');
const progressSnippet=cockpit.slice(cockpit.indexOf('  function clearProgress(){'),cockpit.indexOf('  function render(d){'));
function progress(data){
  const elements=new Map(['check-progress','check-progress-bar','check-progress-text'].map(id=>[id,{hidden:false,value:0,max:1,textContent:'',removeAttribute(k){delete this[k]}}]));
  runInNewContext(progressSnippet+'\nrenderProgress(data);',{el:id=>elements.get(id),data});
  return {bar:elements.get('check-progress-bar'),text:elements.get('check-progress-text').textContent};
}
const exactHead='b'.repeat(40),exactBase='a'.repeat(40);
const check=(name,status)=>({name,status,headSha:exactHead});
const evidence={evidenceStatus:'partial_current',exact:{headSha:exactHead,baseSha:exactBase},live:{headMatches:true,baseMatches:true,currentHeadSha:exactHead,currentBaseSha:exactBase}};
test('exact-head progress explicitly separates skips and unknown from passes',()=>{
  const out=progress({...evidence,checks:[check('CI','passed'),check('Worker','skipped'),check('Runtime','unknown'),check('Other','failed')]});
  assert.equal(out.bar.max,4);assert.equal(out.bar.value,1);assert.equal(out.bar.hidden,false);
  assert.match(out.text,/1 of 4 observed checks passed/);assert.match(out.text,/1 skipped/);assert.match(out.text,/1 unknown/);
  assert.match(out.text,/Required-check coverage remains unverified/);
});
test('ambiguous duplicate names and stale exact identity never inflate numeric progress',()=>{
  for(const data of [{...evidence,checks:[check('CI','passed'),check('CI','passed')]},{...evidence,checks:[check('','passed')]},{...evidence,live:{...evidence.live,headMatches:false},checks:[check('CI','passed')]}]){
    const out=progress(data);assert.equal(out.bar.hidden,true);assert.match(out.text,/UNKNOWN/);
  }
});
