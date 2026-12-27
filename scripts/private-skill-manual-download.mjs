#!/usr/bin/env node
// Owner-local manual download only. No stored browser session, scripts in pages, credential reads,
// private APIs, automated clicks, directory crawling, uploads, disable/delete/revoke or scraping.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createHash,createPublicKey,generateKeyPairSync,randomBytes,sign,verify } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';

const entry = 'https://claude.ai/customize/skills';
export function allowedDownloadURL(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return url.origin === 'https://claude.ai' && !url.username && !url.password;
    if (url.protocol === 'blob:') return url.origin === 'https://claude.ai';
    return false;
  } catch { return false; }
}
export function checkedSimilarityThreshold(value='0.95') {
  if(typeof value!=='string'||!/^(?:0\.[0-9]{1,6}|1(?:\.0{1,6})?)$/.test(value)||Number(value)<0.95||Number(value)>1)throw Error('invalid_similarity_threshold');
  return value;
}
export function buildIntakeArgs(downloadPath, name, values) {
  const args = [fileURLToPath(new URL('./private-skill-export-intake.py', import.meta.url)),
    '--input', downloadPath, '--input-name', name, '--output', values.output];
  if (values.threshold!==undefined) args.push('--threshold',checkedSimilarityThreshold(values.threshold));
  if (values['owner-baseline']) args.push('--owner-baseline', values['owner-baseline'], '--owner-source-root', values['owner-source-root']);
  return args;
}
const MAX_RECEIPT_BYTES=64*1024*1024;
const HASH=/^[0-9a-f]{64}$/;
async function digestRegular(path) {
  const fh=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  const h=createHash('sha256');
  const buf=Buffer.alloc(65536);
  let bytes=0;
  try {
    const stat=await fh.stat();
    if(!stat.isFile()||stat.size>MAX_RECEIPT_BYTES) throw Error('invalid_receipt_file');
    while(true){
      const {bytesRead}=await fh.read(buf,0,buf.length,null);
      if(bytesRead===0)break;
      bytes+=bytesRead;
      if(bytes>MAX_RECEIPT_BYTES)throw Error('invalid_receipt_file');
      h.update(buf.subarray(0,bytesRead));
    }
    if(bytes!==stat.size)throw Error('receipt_size_changed');
    return {sha256:h.digest('hex'),bytes};
  }finally{await fh.close()}
}
function validDigest(x){return x&&typeof x.sha256==='string'&&x.sha256.length===64&&HASH.test(x.sha256)&&Number.isSafeInteger(x.bytes)&&x.bytes>=0&&x.bytes<=MAX_RECEIPT_BYTES&&Object.keys(x).sort().join(',')==='bytes,sha256'}
const sourceClasses=['official-claude-https-download','official-claude-origin-blob-download'];
const retentionClasses=['ephemeral-hash-only','owner-selected-new-private-copy'];
function canonicalPayload(p){
  if(!p||Object.keys(p).sort().join(',')!=='archive,archiveRetention,clock,downloadSourceClass,manifest,nonce,schema,timestampUtc'
    ||p.schema!=='fcr.private-skill-export-custody.v1'||p.clock!=='local-utc-unverified'
    ||typeof p.nonce!=='string'||!HASH.test(p.nonce)
    ||typeof p.timestampUtc!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(p.timestampUtc)||!Number.isFinite(Date.parse(p.timestampUtc))
    ||!sourceClasses.includes(p.downloadSourceClass)||!retentionClasses.includes(p.archiveRetention)||!validDigest(p.archive)||!validDigest(p.manifest))throw Error('invalid_receipt_payload');
  return Buffer.from(JSON.stringify({schema:p.schema,clock:p.clock,nonce:p.nonce,timestampUtc:p.timestampUtc,downloadSourceClass:p.downloadSourceClass,archiveRetention:p.archiveRetention,
    archive:{sha256:p.archive.sha256,bytes:p.archive.bytes},manifest:{sha256:p.manifest.sha256,bytes:p.manifest.bytes}}));
}
export function createDownloadReceipt(archive,manifest,downloadSourceClass,archiveRetention='ephemeral-hash-only'){
  const payload={schema:'fcr.private-skill-export-custody.v1',clock:'local-utc-unverified',
    nonce:randomBytes(32).toString('hex'),timestampUtc:new Date().toISOString(),downloadSourceClass,archiveRetention,archive,manifest};
  const encoded=canonicalPayload(payload);
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  return {payload,signatureAlgorithm:'Ed25519',keyPurpose:'ephemeral-self-signed-integrity-not-identity',
    publicKeySpki:publicKey.export({type:'spki',format:'der'}).toString('base64'),signature:sign(null,encoded,privateKey).toString('base64')};
}
export function verifyDownloadReceipt(receipt){
  try{
    if(!receipt||Object.keys(receipt).sort().join(',')!=='keyPurpose,payload,publicKeySpki,signature,signatureAlgorithm'
       ||receipt.signatureAlgorithm!=='Ed25519'||receipt.keyPurpose!=='ephemeral-self-signed-integrity-not-identity'
       ||typeof receipt.publicKeySpki!=='string'||typeof receipt.signature!=='string'
       ||receipt.publicKeySpki.length>128||receipt.signature.length>128)return false;
    const pub=Buffer.from(receipt.publicKeySpki,'base64'),sig=Buffer.from(receipt.signature,'base64');
    if(pub.toString('base64')!==receipt.publicKeySpki||sig.toString('base64')!==receipt.signature||sig.length!==64)return false;
    const key=createPublicKey({key:pub,type:'spki',format:'der'});
    if(key.asymmetricKeyType!=='ed25519')return false;
    return verify(null,canonicalPayload(receipt.payload),key,sig);
  }catch{return false}
}
/** Copy only to an explicitly selected new private file. Never overwrite or remove any file. */
export async function retainArchive(source,destination){
  const input=await open(source,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  let output;
  const h=createHash('sha256');
  const buffer=Buffer.alloc(65536);
  let bytes=0;
  try{
    const info=await input.stat();
    if(!info.isFile()||info.size>MAX_RECEIPT_BYTES)throw Error('invalid_retained_archive');
    output=await open(destination,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
    while(true){
      const {bytesRead}=await input.read(buffer,0,buffer.length,null);
      if(bytesRead===0)break;
      bytes+=bytesRead;
      if(bytes>MAX_RECEIPT_BYTES)throw Error('invalid_retained_archive');
      let offset=0;
      while(offset<bytesRead){
        const {bytesWritten}=await output.write(buffer,offset,bytesRead-offset,null);
        if(bytesWritten<=0)throw Error('retention_write_failed');
        offset+=bytesWritten;
      }
      h.update(buffer.subarray(0,bytesRead));
    }
    if(bytes!==info.size)throw Error('retention_source_changed');
    await output.sync();
  }finally{
    try{if(output)await output.close()}finally{await input.close()}
  }
  const expected={sha256:h.digest('hex'),bytes};
  const held=await digestRegular(destination);
  const sourceAfter=await digestRegular(source);
  if(expected.sha256!==held.sha256||expected.bytes!==held.bytes
     ||expected.sha256!==sourceAfter.sha256||expected.bytes!==sourceAfter.bytes)throw Error('retention_digest_mismatch');
  return expected;
}
async function writeReceipt(path,receipt){
  const f=await open(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  try{await f.writeFile(JSON.stringify(receipt,null,2)+'\n','utf8')}finally{await f.close()}
}
async function main() {
  const {values}=parseArgs({options:{output:{type:'string'},'owner-baseline':{type:'string'},
    'owner-source-root':{type:'string'},threshold:{type:'string'},receipt:{type:'string'},'retain-archive':{type:'string'}},strict:true,allowPositionals:false});
  if (!values.output || Boolean(values['owner-baseline'])!==Boolean(values['owner-source-root'])) {
    throw Error('Supply --output NEW_PRIVATE_FILE and optionally both owner baseline and owner source root.');
  }
  checkedSimilarityThreshold(values.threshold);
  if(values['retain-archive']&&!values.receipt)throw Error('Archive retention requires an explicit receipt path.');
  const destinations=[values.output,values.receipt,values['retain-archive']].filter(Boolean).map(x=>resolve(x));
  if(new Set(destinations).size!==destinations.length)throw Error('Output, receipt and retained archive must be distinct new paths.');
  const {chromium}=await import('playwright');
  const browser = await chromium.launch({headless:false});
  const context = await browser.newContext({acceptDownloads:true});
  const prompt = createInterface({input:process.stdin,output:process.stdout});
  try {
    const page = await context.newPage();
    await page.goto(entry,{waitUntil:'domcontentloaded'});
    console.log('Sign in yourself using the official UI. Select only a skill you are authorized to download.');
    console.log('No account or page state is read. Do not click Download yet.');
    const answer = await prompt.question('When you have selected an authorized skill, type READY, then manually click its official Download: ');
    if (answer !== 'READY') return;
    const download = await page.waitForEvent('download',{timeout:600000});
    if (!allowedDownloadURL(download.url())) throw Error('Unsupported download origin. Use the manually downloaded file with offline intake.');
    if (await download.failure()) throw Error('Download did not complete.');
    const name=download.suggestedFilename();
    if (/[\\/]/.test(name) || !(name.toLowerCase()==='skill.md'||name.toLowerCase().endsWith('.zip'))) throw Error('Unsupported download filename.');
    const approved=await prompt.question('Confirm this is the authorized owner-selected skill download. Type INTAKE to hash locally: ');
    if (approved!=='INTAKE') return;
    const temporaryPath=await download.path();
    let path=temporaryPath;
    let before;
    let retention='ephemeral-hash-only';
    if(values.receipt){
      const confirmation=await prompt.question('Optional one-time signed local receipt (not device identity): type RECEIPT to consent to the archive hash, random nonce and local timestamp: ');
      if(confirmation!=='RECEIPT')return;
      before=await digestRegular(path);
      if(values['retain-archive']){
        const keep=await prompt.question('Optional new private local archive copy. Type RETAIN to keep the downloaded bytes at your selected path: ');
        if(keep!=='RETAIN')return;
        const retained=await retainArchive(temporaryPath,values['retain-archive']);
        if(before.sha256!==retained.sha256||before.bytes!==retained.bytes)throw Error('Archive changed; no receipt written.');
        path=values['retain-archive'];
        retention='owner-selected-new-private-copy';
      }
    }
    const result=spawnSync('python3',buildIntakeArgs(path,name,values),{shell:false,stdio:'inherit',timeout:120000});
    if (result.error || result.status!==0) throw Error('Offline private intake failed.');
    if(before){
      const after=await digestRegular(path);
      if(before.sha256!==after.sha256||before.bytes!==after.bytes)throw Error('Archive changed; no custody receipt written.');
      const manifest=await digestRegular(values.output);
      const sourceClass=new URL(download.url()).protocol==='blob:'?sourceClasses[1]:sourceClasses[0];
      await writeReceipt(values.receipt,createDownloadReceipt(after,manifest,sourceClass,retention));
    }
    console.log(retention==='owner-selected-new-private-copy'?'Private manifest and retained archive created.':'Private manifest created. Browser temporary archive is ephemeral; use offline intake or explicit retention to keep original bytes.');
  } finally {
    prompt.close();
    await context.close();
    await browser.close();
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]) {
  main().catch(()=>{ console.error('Manual intake stopped. Use offline intake for a trusted manually downloaded file.');process.exitCode=1; });
}
