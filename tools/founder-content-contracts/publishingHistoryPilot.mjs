import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, link, unlink, realpath } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { reconcileHistoryExport } from './publishingHistoryExport.mjs';
import { scanFacebookPageHistory } from './publishingHistoryFacebook.mjs';
import { scanXHistory } from './publishingHistoryX.mjs';
import { reconcilePublishingHistory } from './publishingHistory.mjs';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const ID=/^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,239}$/;
const MAX_BYTES=32*1024*1024;
const own = s => typeof process.getuid !== 'function' || s.uid === process.getuid();
const aad=(owner,receiptId)=>Buffer.from(JSON.stringify(['fcr/publishing-history-local-receipt@v1',owner,receiptId]));
const validOwner=owner=>typeof owner==='string'&&ID.test(owner);
async function privateDirectory(path) {
  const s=await lstat(path);
  if(!s.isDirectory()||!own(s)||(s.mode&0o077)!==0) throw Error('private directory required');
}
async function privateRead(path,limit=MAX_BYTES){
  const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
    const s=await handle.stat();
    if(!s.isFile()||!own(s)||(s.mode&0o077)!==0||s.size>limit)throw Error('private bounded file required');
    const buffer=Buffer.alloc(s.size+1);
    let offset=0;
    while(offset<buffer.length){
      const {bytesRead}=await handle.read(buffer,offset,buffer.length-offset,null);
      if(!bytesRead)break;
      offset+=bytesRead;
    }
    if(offset!==s.size)throw Error('file changed during read');
    return buffer.subarray(0,offset);
  } finally {await handle.close();}
}

/** Local, operator-owned POSIX filesystem only. This is not a hosted
 * authorization mechanism or a production database. The caller must keep
 * the root, key and owner binding private and trusted. */
export async function createPrivateHistoryStore({root,key}){
  if(process.platform==='win32'||!Buffer.isBuffer(key)||key.length!==32||typeof root!=='string'||!root)throw Error('private directory and 32-byte key required');
  const path=resolve(root);
  await privateDirectory(path);
  const canonical=await realpath(path);
  const secret=Buffer.from(key);
  async function checkRoot(){await privateDirectory(path);if(await realpath(path)!==canonical)throw Error('private directory changed');}
  return Object.freeze({
    async save({owner,report}){
      if(!validOwner(owner)||report?.contract!=='fcr/publishing-history-export-report@v1'||!Array.isArray(report.reconciliation?.coverage)||report.reconciliation.coverage.some(c=>c.scope?.owner!==owner))throw Error('invalid receipt scope');
      await checkRoot();
      const receiptId=randomUUID(),iv=randomBytes(12);
      const cipher=createCipheriv('aes-256-gcm',secret,iv);
      cipher.setAAD(aad(owner,receiptId));
      const plaintext=Buffer.from(JSON.stringify(report));
      if(plaintext.length>MAX_BYTES/2)throw Error('receipt too large');
      const ciphertext=Buffer.concat([cipher.update(plaintext),cipher.final()]);
      const envelope=JSON.stringify({version:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')});
      const temp=join(path,'.'+receiptId+'.tmp'),final=join(path,receiptId+'.json');
      const handle=await open(temp,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
      try{
        try{await handle.writeFile(envelope,'utf8');await handle.sync();}finally{await handle.close();}
        await checkRoot();
        await link(temp,final);
        await unlink(temp);
        const directory=await open(path,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
        try{await directory.sync();}finally{await directory.close();}
      }catch(error){
        // Clean up only this invocation's temporary file. Never delete a
        // final receipt, including when its persistence outcome is ambiguous.
        try{await unlink(temp);}catch{}
        throw error;
      }
      return receiptId;
    },
    async read({owner,receiptId}){
      try{
        if(!validOwner(owner)||typeof receiptId!=='string'||!UUID.test(receiptId))throw Error('invalid scope');
        await checkRoot();
        const envelope=JSON.parse(await privateRead(join(path,receiptId+'.json')));
        if(envelope.version!==1||typeof envelope.iv!=='string'||typeof envelope.tag!=='string'||typeof envelope.ciphertext!=='string')throw Error('invalid envelope');
        const iv=Buffer.from(envelope.iv,'base64'),tag=Buffer.from(envelope.tag,'base64');
        if(iv.length!==12||tag.length!==16)throw Error('invalid envelope');
        const decipher=createDecipheriv('aes-256-gcm',secret,iv,{authTagLength:16});
        decipher.setAAD(aad(owner,receiptId));decipher.setAuthTag(tag);
        const report=JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext,'base64')),decipher.final()]));
        if(report?.contract!=='fcr/publishing-history-export-report@v1'||!Array.isArray(report.reconciliation?.coverage)||report.reconciliation.coverage.some(c=>c.scope?.owner!==owner))throw Error('invalid scope');
        return report;
      }catch{throw Error('receipt unavailable');}
    }
  });
}

export async function runPublishingHistoryPilot({owner,authorizedScopes,bundle,store}){
  if(!validOwner(owner)||!Array.isArray(authorizedScopes)||!authorizedScopes.length||authorizedScopes.some(s=>s?.owner!==owner))throw Error('owner scope authorization required');
  if(!store||typeof store.save!=='function')throw Error('receipt persistence required');
  const report=await reconcileHistoryExport(bundle,{authorizedScopes});
  let receiptId;
  try{
    receiptId=await store.save({owner,report});
    if(typeof receiptId!=='string'||!UUID.test(receiptId))throw Error('invalid storage receipt');
  }catch{throw Error('receipt persistence failed');}
  return {contract:'fcr/publishing-history-pilot-summary@v1',status:'STORED_LOCAL',receiptId,providerCompleteness:'UNKNOWN',exactCandidateGroups:report.reconciliation.candidateGroups.length,nearCandidates:report.nearMatch.candidates.length,conflicts:report.reconciliation.conflictCount,nearMatchState:report.nearMatch.state,authorizesPublication:false,authorizesDeletion:false};
}


/** Persist one explicitly authorized Page observation, including unique
 * fingerprints, not just matches. An unavailable provider remains UNKNOWN.
 * This is local storage only, with no publishing or sharing authority. */
export async function runFacebookHistoryPilot({owner,authorizedScopes,binding,from,to,maxPages=10,store,fetchImpl,now}){
  const scope={owner,provider:'facebook',platform:'facebook',account:binding?.pageId};
  const fields=['owner','provider','platform','account'];
  if(!validOwner(owner)||binding?.owner!==owner||!Array.isArray(authorizedScopes)||!authorizedScopes.length||
    authorizedScopes.length>100||authorizedScopes.some(s=>s?.owner!==owner)||
    !authorizedScopes.some(s=>fields.every(k=>s?.[k]===scope[k])))throw Error('owner scope authorization required');
  if(!store||typeof store.save!=='function')throw Error('receipt persistence required');
  const observation=await scanFacebookPageHistory({binding,scope,from,to,maxPages,fetchImpl,now});
  const reconciliation=reconcilePublishingHistory([observation]);
  const report={
    contract:'fcr/publishing-history-export-report@v1',
    evidenceSource:'FACEBOOK_PAGE_READ_OBSERVATION',
    reconciliation,observations:[observation],
    nearMatch:{state:'NOT_EVALUATED_HASH_ONLY',candidates:[],accuracy:'UNKNOWN'},
    authorizesPublication:false,authorizesDeletion:false,authorizesExternalSharing:false
  };
  let receiptId;
  try{
    receiptId=await store.save({owner,report});
    if(typeof receiptId!=='string'||!UUID.test(receiptId))throw Error('invalid storage receipt');
  }catch{throw Error('receipt persistence failed');}
  return {contract:'fcr/publishing-history-pilot-summary@v1',status:'STORED_LOCAL',receiptId,
    source:'FACEBOOK_PAGE_READ_OBSERVATION',scanState:observation.state,
    pages:observation.pages,observedRecords:observation.records.length,
    providerCompleteness:'UNKNOWN',nearMatchState:report.nearMatch.state,
    authorizesPublication:false,authorizesDeletion:false,authorizesExternalSharing:false};
}



/** Opt-in local X observation with separate operator scope, budget and
 * retention gates. No automatic provider calls or external sharing. */
export async function runXHistoryPilot({owner,authorizedScopes,binding,from,to,maxPages=10,store,fetchImpl,now}){
  const scope={owner,provider:'x',platform:'x',account:binding?.userId};
  const fields=['owner','provider','platform','account'];
  if(!validOwner(owner)||binding?.owner!==owner||!Array.isArray(authorizedScopes)||!authorizedScopes.length||
    authorizedScopes.length>100||authorizedScopes.some(s=>s?.owner!==owner)||
    !authorizedScopes.some(s=>fields.every(k=>s?.[k]===scope[k])))throw Error('owner scope authorization required');
  if(binding.readBudgetApproved!==true||binding.retentionApproved!==true)throw Error('X read budget and retention approval required');
  if(!store||typeof store.save!=='function')throw Error('receipt persistence required');
  const observation=await scanXHistory({binding,scope,from,to,maxPages,fetchImpl,now});
  const reconciliation=reconcilePublishingHistory([observation]);
  const report={
    contract:'fcr/publishing-history-export-report@v1',
    evidenceSource:'X_ACCOUNT_READ_OBSERVATION',reconciliation,observations:[observation],
    nearMatch:{state:'NOT_EVALUATED_HASH_ONLY',candidates:[],accuracy:'UNKNOWN'},
    authorizesPublication:false,authorizesDeletion:false,authorizesExternalSharing:false
  };
  let receiptId;
  try{
    receiptId=await store.save({owner,report});
    if(typeof receiptId!=='string'||!UUID.test(receiptId))throw Error('invalid storage receipt');
  }catch{throw Error('receipt persistence failed');}
  return {contract:'fcr/publishing-history-pilot-summary@v1',status:'STORED_LOCAL',receiptId,
    source:'X_ACCOUNT_READ_OBSERVATION',scanState:observation.state,
    pages:observation.pages,observedRecords:observation.records.length,
    providerCompleteness:'UNKNOWN',nearMatchState:report.nearMatch.state,
    authorizesPublication:false,authorizesDeletion:false,authorizesExternalSharing:false};
}

/** Reconcile explicitly selected, already encrypted receipts. The operator
 * policy is the authorization boundary; no directory enumeration or provider
 * calls occur. Legacy summaries cannot substitute for record observations. */
export async function reconcileSavedHistoryReceipts({owner,authorizedScopes,receiptIds,store}){
  const fields=['owner','provider','platform','account'];
  const scopeKey=s=>{
    if(!s||!fields.every(k=>typeof s[k]==='string'&&ID.test(s[k]))||s.owner!==owner)throw Error('receipt unavailable');
    return JSON.stringify(fields.map(k=>s[k]));
  };
  if(!validOwner(owner)||!Array.isArray(authorizedScopes)||!authorizedScopes.length||authorizedScopes.length>100)throw Error('owner scope authorization required');
  const allowed=new Set(authorizedScopes.map(scopeKey));
  if(!Array.isArray(receiptIds)||receiptIds.length<2||receiptIds.length>20||new Set(receiptIds).size!==receiptIds.length||receiptIds.some(id=>typeof id!=='string'||!UUID.test(id)))throw Error('invalid receipt set');
  if(!store||typeof store.read!=='function'||typeof store.save!=='function')throw Error('receipt persistence required');
  const observations=[];
  let records=0;
  for(const receiptId of receiptIds){
    const report=await store.read({owner,receiptId});
    const coverage=report.reconciliation?.coverage;
    if(!Array.isArray(coverage)||coverage.some(c=>!allowed.has(scopeKey(c.scope))))throw Error('receipt unavailable');
    if(!Array.isArray(report.observations)||!report.observations.length||report.observations.length!==coverage.length)throw Error('observation evidence unavailable');
    for(let i=0;i<report.observations.length;i++){
      const scan=report.observations[i],c=coverage[i];
      const k=scopeKey(scan.scope);
      if(!allowed.has(k)||k!==scopeKey(c.scope))throw Error('receipt unavailable');
      if(scan.contract!=='fcr/publishing-history-observation@v1'||!Array.isArray(scan.records)||!Array.isArray(scan.conflicts)||
        !['EXHAUSTED','PARTIAL','UNKNOWN'].includes(scan.state)||scan.state!==c.state||scan.from!==c.from||scan.to!==c.to||
        scan.providerCompleteness!=='UNKNOWN'||scan.records.some(r=>scopeKey(r.scope)!==k))throw Error('observation evidence unavailable');
      records+=scan.records.length+scan.conflicts.length;
      if(observations.length>=100||records>10000)throw Error('receipt set limit');
      observations.push(scan);
    }
  }
  const reconciliation=reconcilePublishingHistory(observations);
  const inputState=observations.every(s=>s.state==='EXHAUSTED')?'ALL_SCANS_EXHAUSTED':'PARTIAL_OR_UNKNOWN';
  const report={contract:'fcr/publishing-history-export-report@v1',evidenceSource:'SAVED_RECEIPT_RECONCILIATION',inputReceiptIds:[...receiptIds],observations,reconciliation,
    nearMatch:{state:'NOT_EVALUATED_HASH_ONLY',candidates:[],accuracy:'UNKNOWN'},authorizesPublication:false,authorizesDeletion:false,authorizesExternalSharing:false};
  let receiptId;
  try{
    receiptId=await store.save({owner,report});
    if(typeof receiptId!=='string'||!UUID.test(receiptId))throw Error('invalid storage receipt');
  }catch{throw Error('receipt persistence failed');}
  return {contract:'fcr/publishing-history-receipt-reconciliation-summary@v1',status:'STORED_LOCAL',receiptId,inputReceiptCount:receiptIds.length,
    observationCount:observations.length,inputState,exactCandidateGroups:reconciliation.candidateGroups.length,conflicts:reconciliation.conflictCount,
    nearMatchState:report.nearMatch.state,providerCompleteness:'UNKNOWN',originalAuthor:'UNKNOWN',authorizesPublication:false,authorizesDeletion:false,authorizesExternalSharing:false};
}

/** CLI: the local policy is trusted operator configuration, never a
 * substitute for web session verification. All inputs must be private. */
export async function runHistoryPilotCli({args,env,fetchImpl,now}){
  const [operation,policyPath,input,extra]=args;
  if(extra!==undefined||!['import','inspect','scan-facebook','scan-x','reconcile-receipts'].includes(operation)||!policyPath||!input)throw Error('usage: import|inspect|scan-facebook|scan-x|reconcile-receipts policy.json input');
  if(typeof env.FCR_HISTORY_PILOT_KEY!=='string'||!/^[a-fA-F0-9]{64}$/.test(env.FCR_HISTORY_PILOT_KEY))throw Error('pilot key required');
  const policy=JSON.parse(await privateRead(policyPath,1024*1024));
  if(policy.contract!=='fcr/publishing-history-local-policy@v1'||!validOwner(policy.owner)||typeof policy.root!=='string'||!Array.isArray(policy.authorizedScopes)||!policy.authorizedScopes.length||policy.authorizedScopes.some(s=>s?.owner!==policy.owner))throw Error('invalid local policy');
  const store=await createPrivateHistoryStore({root:policy.root,key:Buffer.from(env.FCR_HISTORY_PILOT_KEY,'hex')});
  if(operation==='import'){
    const bundle=JSON.parse(await privateRead(input,MAX_BYTES));
    return runPublishingHistoryPilot({owner:policy.owner,authorizedScopes:policy.authorizedScopes,bundle,store});
  }
  if(operation==='scan-facebook'){
    const config=policy.facebookHistory;
    if(config?.enabled!==true||typeof config.pageId!=='string'||typeof config.apiVersion!=='string')throw Error('Facebook history binding unavailable');
    const window=JSON.parse(await privateRead(input,16384));
    if(window?.contract!=='fcr/publishing-history-window@v1'||typeof window.from!=='string'||typeof window.to!=='string'||
      Object.keys(window).some(k=>!['contract','from','to','maxPages'].includes(k)))throw Error('invalid scan window');
    return runFacebookHistoryPilot({owner:policy.owner,authorizedScopes:policy.authorizedScopes,
      binding:{owner:policy.owner,pageId:config.pageId,apiVersion:config.apiVersion,accessToken:env.FCR_HISTORY_FACEBOOK_READ_TOKEN},
      from:window.from,to:window.to,maxPages:window.maxPages??10,store,fetchImpl,now});
  }
  if(operation==='scan-x'){
    const config=policy.xHistory;
    if(config?.enabled!==true||typeof config.userId!=='string'||config.readBudgetApproved!==true||config.retentionApproved!==true)throw Error('X history binding or approval unavailable');
    const window=JSON.parse(await privateRead(input,16384));
    if(window?.contract!=='fcr/publishing-history-window@v1'||typeof window.from!=='string'||typeof window.to!=='string'||
      Object.keys(window).some(k=>!['contract','from','to','maxPages'].includes(k)))throw Error('invalid scan window');
    return runXHistoryPilot({owner:policy.owner,authorizedScopes:policy.authorizedScopes,
      binding:{owner:policy.owner,userId:config.userId,readBudgetApproved:config.readBudgetApproved,retentionApproved:config.retentionApproved,accessToken:env.FCR_HISTORY_X_READ_TOKEN},
      from:window.from,to:window.to,maxPages:window.maxPages??10,store,fetchImpl,now});
  }
  if(operation==='reconcile-receipts'){
    const manifest=JSON.parse(await privateRead(input,16384));
    if(manifest?.contract!=='fcr/publishing-history-receipt-set@v1'||Object.keys(manifest).some(k=>!['contract','receiptIds'].includes(k)))throw Error('invalid receipt set');
    return reconcileSavedHistoryReceipts({owner:policy.owner,authorizedScopes:policy.authorizedScopes,receiptIds:manifest.receiptIds,store});
  }
  const report=await store.read({owner:policy.owner,receiptId:input});
  const allowed=new Set(policy.authorizedScopes.map(s=>JSON.stringify([s.owner,s.provider,s.platform,s.account])));
  if(report.reconciliation.coverage.some(c=>!allowed.has(JSON.stringify([c.scope.owner,c.scope.provider,c.scope.platform,c.scope.account]))))throw Error('receipt unavailable');
  const coverage=report.reconciliation.coverage;
  let scanState='NOT_PROVIDER_SCAN', observedRecords=null, exactCandidateGroups=report.reconciliation.candidateGroups.length;
  if(report.observations!==undefined){
    const observations=report.observations;
    const identity=s=>JSON.stringify([s?.owner,s?.provider,s?.platform,s?.account]);
    if(!Array.isArray(observations)||!observations.length||observations.length!==coverage.length||
      observations.some((scan,i)=>!allowed.has(identity(scan?.scope))||identity(scan?.scope)!==identity(coverage[i]?.scope)))throw Error('receipt unavailable');
    let recomputed;
    try{recomputed=reconcilePublishingHistory(observations);}catch{throw Error('receipt unavailable');}
    const fields=['from','to','pages','state','reason','providerCompleteness'];
    if(recomputed.coverage.some((c,i)=>fields.some(k=>c[k]!==coverage[i]?.[k])))throw Error('receipt unavailable');
    scanState=observations.length===1?observations[0].state:
      observations.every(scan=>scan.state==='EXHAUSTED')?'ALL_SCANS_EXHAUSTED':'PARTIAL_OR_UNKNOWN';
    observedRecords=observations.reduce((total,scan)=>total+scan.records.length,0);
    exactCandidateGroups=recomputed.candidateGroups.length;
  }
  return {status:'READBACK_LOCAL',receiptId:input,coverageCount:coverage.length,scanState,observedRecords,
    observedRecordCountMeaning:observedRecords===null?'UNKNOWN':'SCAN_RECORD_OCCURRENCES_NOT_UNIQUE_POSTS',
    exactCandidateGroups,nearCandidates:report.nearMatch.candidates.length,providerCompleteness:'UNKNOWN',
    authorizesPublication:false,authorizesDeletion:false,authorizesExternalSharing:false};
}
