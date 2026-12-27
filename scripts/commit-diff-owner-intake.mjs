#!/usr/bin/env node
/** Owner-local import only. Never calls GitHub, sends alerts, or claims native verification. */
import {reserveExclusivePrivateJson} from './private-cli-receipt.mjs';
import {open, lstat, link} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash, randomBytes} from 'node:crypto';
import {basename, join, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import {trackCommitDiff} from '../src/mcp/github-truth/commitDiffLedger.ts';
const MAX=2*1024*1024, SOURCE='owner-supplied-native-metadata-unverified';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const sha256=/^[a-f0-9]{64}$/;
async function readJSON(path,privateFile=false){
  const f=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{const st=await f.stat();if(!st.isFile()||st.size>MAX||(privateFile&&((st.mode&0o777)!==0o600||(process.getuid&&st.uid!==process.getuid()))))throw Error('invalid_local_file');
    const chunks=[];let total=0;const buf=Buffer.alloc(65536);while(true){const {bytesRead}=await f.read(buf,0,buf.length,null);if(!bytesRead)break;total+=bytesRead;if(total>MAX)throw Error('invalid_local_file');chunks.push(Buffer.from(buf.subarray(0,bytesRead)));}if(total!==st.size)throw Error('local_file_changed');return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }finally{await f.close()}
}
async function checkDirectory(path){const st=await lstat(path);if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o777)!==0o700||(process.getuid&&st.uid!==process.getuid()))throw Error('owner_directory_must_be_private');}
function exactKeys(x,keys){return Boolean(x)&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.slice().sort().join(',');}
const OBS_KEYS=['contract','repositoryId','sourceAuthority','commitSha','repository','parentShas','authoredAt','committedAt','authorAccount','files','counts','observedDefaultBranch','observedDefaultBranchHead','visibility','observedAt','coverage','deployment','evidenceId','metadataDigest','reminder'];
const fullSha=/^[a-f0-9]{40}$/;
const statuses=new Set(['added','modified','removed','renamed','copied','changed']);
function iso(x,nullable=false){if(x===null)return nullable;if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x))return false;try{return new Date(x).toISOString()===x}catch{return false}}
function count(x){return Number.isSafeInteger(x)&&x>=0;}
function cleanPath(x){return typeof x==='string'&&x.length>0&&x.length<=512&&/^[A-Za-z0-9._ /+()-]+$/.test(x)&&x.split('/').every(p=>p&&p!=='.'&&p!=='..'&&p.trim()===p&&!p.endsWith('.'))&&!/(?:gh[pousr]_|github_pat_|sk-[A-Za-z0-9_-]{12,}|AKIA[A-Z0-9]{16}|-----BEGIN|[A-Fa-f0-9]{64,})/i.test(x);}
function sha(x){return typeof x==='string'&&fullSha.test(x)&&!/^0{40}$/.test(x);}
function validObservation(x){
  if(!exactKeys(x,OBS_KEYS)||x.contract!=='fcr/commit-diff-observation@v1'||x.sourceAuthority!==SOURCE||x.visibility!=='owner-private'||!count(x.repositoryId)||x.repositoryId===0||typeof x.repository!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(x.repository)||x.repository.toLowerCase()==='jussray/jbh-private'||!sha(x.commitSha)||!sha(x.observedDefaultBranchHead)||typeof x.observedDefaultBranch!=='string'||x.observedDefaultBranch.length>255||!/^[A-Za-z0-9._/-]+$/.test(x.observedDefaultBranch)||!x.observedDefaultBranch.split('/').every(p=>p&&p!=='.'&&p!=='..')||!iso(x.observedAt)||!iso(x.authoredAt,true)||!iso(x.committedAt,true)||x.coverage!=='complete-exact-commit-file-metadata'||x.deployment!=='not-verified-by-this-observation'||!sha256.test(x.evidenceId)||!sha256.test(x.metadataDigest))return false;
  if(!Array.isArray(x.parentShas)||x.parentShas.length>32||!x.parentShas.every(p=>sha(p)&&p!==x.commitSha)||new Set(x.parentShas).size!==x.parentShas.length)return false;
  if(x.authorAccount!==null&&(!exactKeys(x.authorAccount,['login','kind','attribution'])||typeof x.authorAccount.login!=='string'||!/^(?:[A-Za-z0-9][A-Za-z0-9-]{0,38}|[A-Za-z0-9][A-Za-z0-9-]{0,38}\[bot\])$/.test(x.authorAccount.login)||!['User','Bot'].includes(x.authorAccount.kind)||x.authorAccount.attribution!=='github-account-association-not-signature'))return false;
  if(!Array.isArray(x.files)||x.files.length>=300||!x.files.every(f=>exactKeys(f,['path','status','previousPath','additions','deletions','changes'])&&cleanPath(f.path)&&statuses.has(f.status)&&(f.previousPath===null||cleanPath(f.previousPath))&&((f.status==='renamed'||f.status==='copied')===Boolean(f.previousPath))&&f.previousPath!==f.path&&count(f.additions)&&count(f.deletions)&&count(f.changes)&&f.changes===f.additions+f.deletions)||new Set(x.files.map(f=>f.path)).size!==x.files.length||x.files.some((f,i)=>i>0&&x.files[i-1].path>=f.path))return false;
  if(!exactKeys(x.counts,['files','additions','deletions','changes'])||!Object.values(x.counts).every(count)||x.counts.files!==x.files.length||['additions','deletions','changes'].some(k=>x.counts[k]!==x.files.reduce((sum,f)=>sum+f[k],0)))return false;
  if(!exactKeys(x.reminder,['kind','delivery','ownerOnly','key','evidenceUrl'])||x.reminder.kind!=='source_change_observed'||x.reminder.delivery!=='not-sent'||x.reminder.ownerOnly!==true||x.reminder.key!==`commit-diff:${x.evidenceId}`||x.reminder.evidenceUrl!==`https://github.com/${x.repository}/commit/${x.commitSha}`)return false;
  const identity={contract:x.contract,repositoryId:x.repositoryId,sourceAuthority:x.sourceAuthority,commitSha:x.commitSha};
  const metadata={repository:x.repository,commitSha:x.commitSha,parentShas:x.parentShas,authoredAt:x.authoredAt,committedAt:x.committedAt,authorAccount:x.authorAccount,files:x.files,counts:x.counts};
  return hash(identity)===x.evidenceId&&hash(metadata)===x.metadataDigest;
}
function validExisting(x,candidate){
  if(!exactKeys(x,[...OBS_KEYS,'receiptDigest'])||typeof x.receiptDigest!=='string'||!sha256.test(x.receiptDigest)||x.evidenceId!==candidate.evidenceId)return false;
  const {receiptDigest,...body}=x;
  return validObservation(body)&&hash(body)===receiptDigest;
}
/** Atomic publication by exclusive hardlink from a private, fsynced staged file. Never deletes user artifacts. */
export async function appendLocalObservation(dir,candidate){
  await checkDirectory(dir);
  if(!validObservation(candidate))throw Error('invalid_local_candidate');
  const final=join(dir,candidate.evidenceId+'.json');
  const existing=async()=>{try{const row=await readJSON(final,true);if(!validExisting(row,candidate))throw Error('invalid_existing_receipt');return{state:row.metadataDigest===candidate.metadataDigest?'duplicate':'conflict',evidenceId:candidate.evidenceId,metadataDigest:row.metadataDigest};}catch(e){if(e?.code==='ENOENT')return null;throw e;}};
  const prior=await existing();if(prior)return prior;
  const stage=join(dir,'.staged-'+randomBytes(16).toString('hex')+'.json');const payload=Buffer.from(JSON.stringify({...candidate,receiptDigest:hash(candidate)},null,2)+'\n');if(payload.length>MAX)throw Error('local_receipt_too_large');
  const f=await open(stage,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  try{await f.writeFile(payload);await f.sync();}finally{await f.close()}
  try{await link(stage,final);}catch(e){if(e?.code==='EEXIST'){const result=await existing();if(result)return result;}throw e;}
  const d=await open(dir,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);try{await d.sync();}finally{await d.close();}
  return{state:'inserted',evidenceId:candidate.evidenceId,metadataDigest:candidate.metadataDigest};
}
/** Explicit selected export; supplied identity/ancestry are not independently authenticated. */
export async function importLocalMetadata(inputPath,dir){
  await checkDirectory(dir);const envelope=await readJSON(inputPath);
  if(!envelope||envelope.sourceClass!=='owner-selected-github-metadata-export'||!Array.isArray(envelope.pages)||envelope.pages.length>3||envelope.pages.length===0)throw Error('invalid_owner_metadata_export');
  let checks=0,used=0;
  const result=await trackCommitDiff(envelope.repository,envelope.commitSha,{
    resolveOwnerScope:async()=>{const s=++checks===1?envelope.initialScope:envelope.finalScope;return s&&typeof s==='object'?{...s,sourceAuthority:SOURCE}:null},
    readExactCommitPage:async(_,__,page)=>{used=page;if(page>envelope.pages.length||page===envelope.pages.length&&envelope.pages[page-1]?.linkState!=='end'||page<envelope.pages.length&&envelope.pages[page-1]?.linkState!=='next')throw Error('incomplete_metadata_export');return envelope.pages[page-1]},
    appendOnce:async obs=>{if(used!==envelope.pages.length)throw Error('unconsumed_pages');return appendLocalObservation(dir,obs)},now:()=>new Date()
  });
  if(result.state==='inserted')return{state:result.state,evidenceId:result.observation.evidenceId,metadataDigest:result.observation.metadataDigest,sourceAuthority:SOURCE,receiptFile:result.observation.evidenceId+'.json',reminderSent:false,deploymentVerified:false};
  if(result.state==='duplicate')return{...result,sourceAuthority:SOURCE,reminderSent:false,deploymentVerified:false};
  return result;
}
async function main(){
  const {values}=parseArgs({options:{input:{type:'string'},'ledger-dir':{type:'string'},'owner-approved':{type:'boolean'},output:{type:'string'}},strict:true,allowPositionals:false});
  if(!values.input||!values.output||!values['ledger-dir']||values['owner-approved']!==true)throw Error('explicit_owner_input_required');
  // An output reservation must not masquerade as an append-only ledger record.
  if (/^(?:[a-f0-9]{64}\.json|\.staged-)/i.test(basename(values.output))) throw Error('reserved_ledger_receipt_name');
  const output=reserveExclusivePrivateJson(values.output);
  let result;
  try {
    result=await importLocalMetadata(resolve(values.input),resolve(values['ledger-dir']));
    output.write(result);
    output.close();
  } catch {
    // Import may already have published its immutable receipt. Do not claim
    // success or roll back; the same bounded metadata can deduplicate on retry.
    console.error('OWNER_LOCAL_METADATA_RESULT_UNRECORDED');
    process.exitCode=1;
    return;
  } finally {
    try { output.close(); } catch { console.error('OWNER_LOCAL_METADATA_RESULT_UNRECORDED'); process.exitCode=1; }
  }
  console.log('OWNER_LOCAL_METADATA_RECEIPT_WRITTEN');
  if(result.state==='unverified')process.exitCode=1;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])main().catch(()=>{console.error('OWNER_LOCAL_METADATA_INTAKE_STOPPED');process.exitCode=1});
