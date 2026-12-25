import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import worker from './worker.mjs';
const {chromium}=await import(process.env.OLYMPUS_PLAYWRIGHT_MODULE||'playwright');
const root=new URL('./public/',import.meta.url);
const server=createServer(async(req,res)=>{
 const request=new Request('https://www.olympus.foundercontrolroom.org'+req.url,{method:req.method});
 const response=await worker.fetch(request,{ASSETS:{async fetch(r){const p=new URL(r.url).pathname;return new Response(await readFile(new URL(p==='/'?'index.html':p.slice(1),root)))}}});
 res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port;
let browser;
try {
 browser=await chromium.launch({headless:true,...(process.env.OLYMPUS_CHROMIUM_PATH?{executablePath:process.env.OLYMPUS_CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-background-networking']});
 for (const width of [1280,390,320]) {
  const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(url+'/'))external.push(r.url())});await page.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
  const r=await page.goto(url);assert.equal(r.status(),200);
  assert.equal(await page.locator('h1').textContent(),'Olympus');assert.equal(await page.locator('.guardian').count(),6);assert.equal(await page.locator('.guardian a').count(),6);
  assert.ok(await page.locator('.guardian img').evaluateAll(images=>images.every(i=>i.complete&&i.naturalWidth>0)));
  assert.equal(await page.locator('form,input,iframe,script').count(),0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('link',{name:'Explore the guardians'}).click();assert.ok(page.url().endsWith('#guardians'));
  assert.equal(await page.locator('.guardian small').count(),6);
  await page.locator('summary').click();assert.equal(await page.locator('.credits li').count(),6);assert.equal(errors.length,0);assert.deepEqual(external,[]);
  if(process.env.OLYMPUS_SCREENSHOT_DIR)await page.screenshot({path:process.env.OLYMPUS_SCREENSHOT_DIR+'/olympus-'+width+'.png',fullPage:true});
  await page.close();console.log('OLYMPUS_BROWSER_PASS',width);
 }
}finally{if(browser)await browser.close();server.close()}
