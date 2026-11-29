import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkRequestUrl } from '../scripts/external-site-snapshot.mjs';

const origin = 'https://www.foundercontrolroom.org';
const out = path.resolve('test-results/fcr-live-visual-witness');
mkdirSync(out, { recursive: true });
const results = [];
const browser = await chromium.launch();
try {
  for (const [name, viewport] of Object.entries({desktop:{width:1440,height:900},mobile:{width:390,height:844}})) {
    const record = {name,viewport,status:'BLOCKED',httpStatus:null,artworkCount:0,artworkReadyCount:0,overflow:null,pageErrorCount:0};
    let blocked = false;
    const context = await browser.newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block'});
    try {
      await context.routeWebSocket('**/*', socket => {blocked=true;socket.close();});
      await context.route('**/*', async route => {
        try {
          const req=route.request();
          if(new URL(req.url()).origin!==origin || !['GET','HEAD'].includes(req.method()) || !(await checkRequestUrl(req.url())).ok) {
            blocked=true;await route.abort();return;
          }
          const response=await route.fetch({maxRedirects:0,timeout:15000});
          if(response.status()>=300&&response.status()<400){blocked=true;await route.abort();return;}
          await route.fulfill({response});
        }catch{blocked=true;await route.abort().catch(()=>undefined);}
      });
      const page=await context.newPage();
      page.on('pageerror',()=>{record.pageErrorCount+=1;});
      const response=await page.goto(origin+'/',{waitUntil:'load',timeout:30000});
      record.httpStatus=response?.status()??null;
      const artwork=await page.locator('.card-photo').evaluateAll(async cards=>Promise.all(cards.map(async card=>{
        const match=getComputedStyle(card).backgroundImage.match(/^url\(["']?([^"']+?)["']?\)$/);
        if(!match)return false;
        const image=new Image();image.src=match[1];
        try{await image.decode();return image.naturalWidth>0;}catch{return false;}
      })));
      record.artworkCount=artwork.length;
      record.artworkReadyCount=artwork.filter(Boolean).length;
      record.overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
      const proofLinks=await page.locator('.live-proof').isVisible();
      record.status=blocked?'BLOCKED':response?.ok()&&new URL(page.url()).origin===origin&&!record.overflow&&record.pageErrorCount===0&&record.artworkCount===4&&record.artworkReadyCount===4&&proofLinks?'OBSERVED':'REVIEW_REQUIRED';
    }catch{record.status='BLOCKED';}finally{results.push(record);await context.close();}
  }
}finally{await browser.close();}
const sourceSha=/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA||'')?process.env.GITHUB_SHA:null;
const receipt={kind:'fcr-live-redacted-observation',witnessSourceSha:sourceSha,productionVisualParity:'UNVERIFIED',deployedIdentity:'UNVERIFIED',rawArtifactsCaptured:false,results};
writeFileSync(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt));
if(results.some(result=>result.status!=='OBSERVED'))process.exitCode=1;
