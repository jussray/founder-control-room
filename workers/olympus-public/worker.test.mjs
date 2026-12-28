import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import worker from './worker.mjs';
const origin='https://www.olympus.foundercontrolroom.org';
const root=new URL('./public/',import.meta.url);
let calls=[];
const env={ASSETS:{async fetch(req){calls.push(req); const url=new URL(req.url);const file=url.pathname==='/'?'index.html':url.pathname.slice(1);return new Response(req.method==='HEAD'?null:readFileSync(new URL(file,root)),{headers:{'Set-Cookie':'fixture=not-for-client','X-Private':'fixture'}})}}};
const request=(path,options={})=>worker.fetch(new Request(origin+path,options),env);
test('two exact HTTPS hosts serve only the local directory',async()=>{
 for(const host of ['www.olympus.foundercontrolroom.org','olympus.foundercontrolroom.org']){
 const r=await worker.fetch(new Request('https://'+host+'/'),env);
 assert.equal(r.status,200);assert.match(await r.text(),/<h1>Olympus<\/h1>/);
 assert.equal(r.headers.get('Set-Cookie'),null);assert.equal(r.headers.get('X-Private'),null);
 assert.match(r.headers.get('Content-Security-Policy'),/default-src 'none'/);
 }
 for(const name of ['zeus','poseidon','hades','persephone','hermes','athena']){
 const r=await request('/assets/'+name+'.jpg');assert.equal(r.status,200);assert.equal(r.headers.get('Content-Type'),'image/jpeg');assert.ok((await r.arrayBuffer()).byteLength>1000);
 }
 const css=await request('/styles.css');assert.equal(css.status,200);assert.match(await css.text(),/\.guardian/);
});
test('private host/path, methods, query and alternate ports never call asset binding',async()=>{
 calls=[];for(const url of [origin+'/api',origin+'/admin',origin+'/login',origin+'/signup',origin+'/assets/private.jpg',origin+'/index.html',origin+'/?token=fixture','https://foundercontrolroom.org/','https://zeus.foundercontrolroom.org/','https://www.olympus.foundercontrolroom.org.evil.invalid/','http://www.olympus.foundercontrolroom.org/','https://www.olympus.foundercontrolroom.org:444/'])assert.equal((await worker.fetch(new Request(url),env)).status,404,url);
 for(const method of ['POST','PUT','DELETE','OPTIONS'])assert.equal((await request('/',{method})).status,405);
 assert.equal(calls.length,0);
});
test('HEAD strips body; request headers do not forward; provider failures are closed',async()=>{
 calls=[];const n=await request('/',{method:'HEAD',headers:{Authorization:'fixture',Cookie:'fixture'}});assert.equal(n.status,200);assert.equal(await n.text(),'');assert.equal(calls[0].headers.get('Authorization'),null);assert.equal(calls[0].headers.get('Cookie'),null);
 for(const e of [undefined,{}, {ASSETS:{fetch:async()=>new Response('private fixture',{status:302,headers:{Location:'https://private.invalid'}})}},{ASSETS:{fetch:async()=>{throw Error('fixture')}}}])assert.equal((await worker.fetch(new Request(origin+'/'),e)).status,503);
});
test('only six verified historical assets; all links clearly proposed; no auth or scripts',()=>{
 const provenance=JSON.parse(readFileSync(new URL('./artwork-provenance.json',import.meta.url)));
 assert.equal(provenance.length,6);const html=readFileSync(new URL('index.html',root),'utf8');
 assert.deepEqual(readdirSync(root).sort(),['assets','index.html','styles.css']);
 assert.deepEqual(readdirSync(new URL('assets/',root)).sort(),provenance.map(a=>a.guardian.toLowerCase()+'.jpg').sort());
 for(const a of provenance){const name=a.guardian.toLowerCase();
 assert.equal(a.license,'CC0 / Public Domain');assert.equal(a.public_domain,true);assert.equal(createHash('sha256').update(readFileSync(new URL('assets/'+name+'.jpg',root))).digest('hex'),a.sha256);
 assert.ok(html.includes('https://'+name+'.foundercontrolroom.org'));assert.ok(html.includes(a.source));}
 assert.equal((html.match(/Planned address · availability unverified/g)||[]).length,6);
 assert.doesNotMatch(html,/<(?:script|form|input|iframe|video|audio)\b/i);
 const config=JSON.parse(readFileSync(new URL('./wrangler.jsonc',import.meta.url)));
 assert.deepEqual(Object.keys(config).sort(),['assets','compatibility_date','main','name','preview_urls','workers_dev'].sort());assert.equal(config.assets.directory,'./public');assert.equal(config.assets.binding,'ASSETS');assert.equal(config.assets.run_worker_first,true);assert.equal(config.workers_dev,false);assert.equal(config.preview_urls,false);
});
