import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, open, unlink, lstat, realpath } from 'node:fs/promises';
import { join, resolve, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
export const targets = Object.freeze(Object.entries({ chief:'chief.jussco.company', promptos:'promptos.jussco.company', fcr:'foundercontrolroom.org', storyengine:'storyengine.jussco.company', sol:'sol.jussco.company', thinktank:'thinktank.jussco.company', juss:'jussco.company', truthweaver:'truthweaver.jussco.company', notes:'notes.jussco.company', jbh:'jussbeautifulhair.com', bip:'sekretbip.net', parents:'parents.sekretbip.net', protect:'protect.jussco.company', protect2:'protect2.jussco.company', lastlaugh:'llcod.games.jussco.company' }).map(([id,host]) => Object.freeze({id,url:`https://${host}/`})));
const hash = b => createHash('sha256').update(b).digest('hex');
const sample = (code, detail = '') => ({code,detail});
const permitted = t => targets.some(x => x.id === t.id && x.url === t.url);
function destination(location, base) {
  try { const u = new URL(location, base); return u.protocol === 'https:' && !u.username && !u.password ? u.origin + (u.pathname === '/' ? '/' : '/[non-root]') : '[unsupported destination]'; } catch { return '[invalid destination]'; }
}
export async function probe(t, fetcher = fetch) {
  if (!permitted(t)) throw Error('TARGET_NOT_APPROVED');
  try {
    const r = await fetcher(t.url,{method:'GET',redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(12000)});
    const status = r.status, location = r.headers.get('location');
    try { await r.body?.cancel(); } catch {}
    if (r.headers.get('cf-mitigated') === 'challenge' || [401,403,429].includes(status)) return {status,availability:sample('ACCESS_UNCERTAIN',String(status)),routing:sample('ROUTING_UNCERTAIN')};
    if (status >= 300 && status < 400) return {status,availability:sample('REACHABLE'),routing:sample('UNEXPECTED_REDIRECT',location ? destination(location,t.url) : '[missing location]')};
    if (status !== 200) return {status,availability:sample('HTTP_FAILURE',String(status)),routing:sample('ROUTING_UNCERTAIN')};
    return {status,availability:sample('REACHABLE'),routing: r.url && r.url !== t.url ? sample('UNEXPECTED_REDIRECT',destination(r.url,t.url)) : sample('DIRECT')};
  } catch { return {status:null,availability:sample('TRANSPORT_UNCERTAIN'),routing:sample('ROUTING_UNCERTAIN')}; }
}
export function advance(previous, observation, at, healthy) {
  const state = previous ? structuredClone(previous) : {confirmed:null,pending:null,count:0,first:null};
  const key = JSON.stringify(observation);
  if (state.confirmed?.key === key) { state.pending=null;state.count=0;state.first=null;return {state,alert:null}; }
  if (state.pending !== key) {state.pending=key;state.count=1;state.first=at;} else state.count++;
  if (state.count < 2) return {state,alert:null};
  const before = state.confirmed;
  const alert = !before && observation.code === healthy ? null : {kind:observation.code === healthy ? 'RECOVERY':'CHANGE',before:before?.observation ?? null,after:observation,firstObservedAt:state.first,confirmedAt:at};
  state.confirmed={key,observation};state.pending=null;state.count=0;state.first=null;
  return {state,alert};
}
export function approvedReference(r) { return Boolean(r && typeof r.approval === 'string' && r.approval.trim() && /^[a-f0-9]{64}$/.test(r.sha256) && /^[a-z0-9_-]+\.png$/.test(r.file)); }
export function classifyScreen(r,capture) {
  if (!r) return sample('BASELINE_MISSING');
  if (!capture?.complete || !Number.isFinite(capture.fraction) || capture.fraction < 0 || capture.fraction > 1) return sample('SCREEN_UNCERTAIN');
  return sample(capture.fraction > 0.02 ? 'SCREEN_DRIFT':'SCREEN_MATCH');
}
async function captureScreen(t, reference, directory, runDir) {
  let browser;
  try {
    const file=join(directory,reference.file), stat=await lstat(file);
    if (!stat.isFile() || stat.size>20_000_000) return {complete:false,reason:'REFERENCE_INVALID'};
    const baseline=await readFile(file);
    if (hash(baseline)!==reference.sha256) return {complete:false,reason:'REFERENCE_HASH_MISMATCH'};
    const {chromium}=await import('playwright'); browser=await chromium.launch({headless:true});
    const ctx=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1,serviceWorkers:'block',acceptDownloads:false});
    let blocked=0;
    await ctx.routeWebSocket('**/*', ws=>{blocked++;ws.close();});
    await ctx.route('**/*',async route=>{
      const req=route.request(), u=new URL(req.url());
      if (!['GET','HEAD'].includes(req.method()) || u.origin!==new URL(t.url).origin || (req.isNavigationRequest() && req.url()!==t.url)) {blocked++;await route.abort();return;}
      try {
        const upstream=await route.fetch({maxRedirects:0,timeout:12000});
        if(upstream.status()>=300 && upstream.status()<400){blocked++;await route.abort();return;}
        await route.fulfill({response:upstream});
      } catch {blocked++;await route.abort().catch(()=>{});}
    });
    const page=await ctx.newPage();const nav=await page.goto(t.url,{waitUntil:'load',timeout:20000});
    if (nav?.status()!==200 || page.url()!==t.url) return {complete:false,reason:'BROWSER_ROUTE_MISMATCH'};
    await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,2000))]));
    const png=await page.screenshot({animations:'disabled',timeout:10000});
    if (page.url()!==t.url) return {complete:false,reason:'BROWSER_ROUTE_MISMATCH'};
    const evidence={screenshotSha256:hash(png),screenshot:t.id+'.png',blockedRequests:blocked};
    await writeFile(join(runDir,evidence.screenshot),png,{mode:0o600,flag:'wx'});
    if (blocked) return {...evidence,complete:false,reason:'REQUESTS_BLOCKED'};
    const offline=await browser.newContext({offline:true}); const comparison=await offline.newPage();
    const fraction=await comparison.evaluate(async ([a,b])=>{
      async function pixels(base64){const im=new Image();im.src='data:image/png;base64,'+base64;await im.decode();if(im.width!==1280||im.height!==720) throw Error('DIMENSIONS');const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;const c=canvas.getContext('2d');c.drawImage(im,0,0);return c.getImageData(0,0,1280,720).data;}
      const x=await pixels(a),y=await pixels(b);let n=0;for(let i=0;i<x.length;i+=4) if(Math.max(Math.abs(x[i]-y[i]),Math.abs(x[i+1]-y[i+1]),Math.abs(x[i+2]-y[i+2]))>24)n++;return n/(x.length/4);
    },[baseline.toString('base64'),png.toString('base64')]);
    return {...evidence,complete:true,fraction};
  } catch { return {complete:false,reason:'CAPTURE_OR_COMPARISON_UNAVAILABLE'}; } finally {await browser?.close().catch(()=>{});}
}
async function json(path,fallback) {try {return JSON.parse(await readFile(path,'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw e;}}
async function atomic(path,value){const tmp=path+'.'+randomUUID();await writeFile(tmp,JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});await rename(tmp,path);}
export async function run(directory, ids=targets.map(t=>t.id), {fetcher=fetch, capture=captureScreen}={}) {
  if(!isAbsolute(directory))throw Error('ABSOLUTE_PRIVATE_DIRECTORY_REQUIRED');
  const root=resolve(directory);await mkdir(root,{recursive:true,mode:0o700});
  const st=await lstat(root);if(!st.isDirectory() || (st.mode&0o077) || await realpath(root)!==root)throw Error('PRIVATE_DIRECTORY_REQUIRED');
  const selected=ids.map(id=>targets.find(t=>t.id===id));if(!selected.length||selected.some(t=>!t)||new Set(ids).size!==ids.length)throw Error('INVALID_TARGETS');
  const lock=join(root,'watch.lock');const handle=await open(lock,'wx',0o600);
  try {
    const refs=await json(join(root,'references.json'),{});const state=await json(join(root,'state.json'),{});
    const runId=new Date().toISOString().replaceAll(':','-')+'-'+randomUUID();const runDir=join(root,runId);await mkdir(runDir,{mode:0o700});const receipts=[],alerts=[];
    for (const t of selected) {
      const http=await probe(t,fetcher);const ref=approvedReference(refs[t.id])?refs[t.id]:null;
      const captured=ref && http.routing.code==='DIRECT' && http.availability.code==='REACHABLE' ? await capture(t,ref,root,runDir):null;
      const observedAt=new Date().toISOString(), screen=classifyScreen(ref,captured);
      const row={url:t.url,observedAt,http,screen,referenceSha256:ref?.sha256??null,capture:captured};receipts.push(row);
      for(const [facet,obs,healthy] of [['availability',http.availability,'REACHABLE'],['routing',http.routing,'DIRECT'],['screen',screen,'SCREEN_MATCH']]){
        const key=t.id+':'+facet; const result=advance(state[key],obs,observedAt,healthy);state[key]=result.state;
        if(result.alert)alerts.push({url:t.url,facet,...result.alert,id:hash(JSON.stringify([t.id,facet,result.alert.firstObservedAt,result.alert.after])),evidence:join(runDir,'receipt.json'),observation:row});
      }
    }
    await atomic(join(runDir,'receipt.json'),{schema:'public-site-watch/v1',runId,receipts,alerts});
    await atomic(join(root,'state.json'),state);
    return alerts;
  } finally {await handle.close();await unlink(lock);}
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){try{const [directory,...ids]=process.argv.slice(2);if(!directory)throw Error('PRIVATE_DIRECTORY_REQUIRED');const alerts=await run(directory,ids.length?ids:undefined);for(const alert of alerts)console.log(JSON.stringify(alert));}catch{console.error('PUBLIC_SITE_WATCH_BLOCKED');process.exitCode=1;}}
