import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const prefix='workers/olympus-public/';
const files=['worker.mjs','wrangler.jsonc','public/index.html','public/styles.css',...['zeus','poseidon','hades','persephone','hermes','athena'].map(n=>'public/assets/'+n+'.jpg')].sort();
const digest=b=>createHash('sha256').update(b).digest('hex');
const git=(...args)=>execFileSync('git',args,{stdio:['ignore','pipe','pipe'],maxBuffer:16*1024*1024});
const sha=process.env.EXPECTED_HEAD_SHA;
const head=git('rev-parse','HEAD').toString().trim();
const live=git('ls-remote','--exit-code','origin','refs/heads/main').toString().trim();
if(process.env.GITHUB_REF!=='refs/heads/main'||!/^[a-f0-9]{40}$/.test(sha??'')||head!==sha||live!==sha+'\trefs/heads/main')throw Error('OLYMPUS_EXACT_MAIN_REQUIRED');
const [mode,raw]=process.argv.slice(2);
if(!['prepare','check'].includes(mode)||!raw)throw Error('OLYMPUS_PREPARE_USAGE');
const dest=resolve(raw);
const tracked=git('ls-tree','-r','--name-only',head,prefix+'public/').toString().trim().split('\n').map(p=>p.slice(prefix.length)).sort();
if(JSON.stringify(tracked)!==JSON.stringify(files.filter(p=>p.startsWith('public/'))))throw Error('OLYMPUS_PUBLIC_SCOPE_MISMATCH');
const source=Object.fromEntries(files.map(p=>[p,git('show',sha+':'+prefix+p)]));
const config=JSON.parse(source['wrangler.jsonc']);
if(JSON.stringify(config)!==JSON.stringify({name:'olympus-public',main:'worker.mjs',compatibility_date:'2026-11-01',workers_dev:false,preview_urls:false,assets:{directory:'./public',binding:'ASSETS',run_worker_first:true,html_handling:'auto-trailing-slash',not_found_handling:'none'}}))throw Error('OLYMPUS_CONFIG_SCOPE_MISMATCH');
const receipt={scope:'olympus-public-only',sourceSha:sha,files:files.map(path=>({path,sha256:digest(source[path])})),preparedOnly:true,uploaded:false,deployed:false,runtimeVerified:false};
if(mode==='prepare'){
 mkdirSync(dest);for(const p of files){const file=join(dest,'source',p);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,source[p],{flag:'wx'});}
 writeFileSync(join(dest,'source-receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
}else{
 if(JSON.stringify(JSON.parse(readFileSync(join(dest,'source-receipt.json'))))!==JSON.stringify(receipt))throw Error('OLYMPUS_RECEIPT_MISMATCH');
 const actual=[];
 function walk(dir,rel=''){for(const entry of readdirSync(dir,{withFileTypes:true})){const p=rel+entry.name;if(entry.isDirectory())walk(join(dir,entry.name),p+'/');else if(entry.isFile())actual.push(p);else throw Error('OLYMPUS_UNSUPPORTED_ENTRY');}}
 walk(join(dest,'source'));
 if(JSON.stringify(actual.sort())!==JSON.stringify(files)||files.some(p=>digest(readFileSync(join(dest,'source',p)))!==digest(source[p])))throw Error('OLYMPUS_BYTES_MISMATCH');
 const bundle=join(dest,'bundle');const names=readdirSync(bundle).sort();
 if(JSON.stringify(names)!==JSON.stringify(['README.md','worker.js','worker.js.map']))throw Error('OLYMPUS_BUNDLE_SCOPE_MISMATCH');
 const map=JSON.parse(readFileSync(join(bundle,'worker.js.map')));
 if(map.sources?.length!==1||map.sources[0]!=='../source/worker.mjs'||digest(Buffer.from(map.sourcesContent?.[0]??''))!==digest(source['worker.mjs'])||!readFileSync(join(bundle,'worker.js')).length)throw Error('OLYMPUS_BUNDLE_SOURCE_MISMATCH');
}
console.log('OLYMPUS_PREPARED_ONLY');
