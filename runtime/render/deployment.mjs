const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const name=/^[a-z][a-z0-9-]{0,62}$/;
const sha=/^[0-9a-f]{40}$/;
const keys=['runtimeDatabaseId','adapterDatabaseId','workerName','databaseName','compatibilityDate','dailyLimit','guardHostname'];
export function createGuardConfig(input){
 if(!input||Object.keys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(input,k)))throw Error('Exact deployment inputs required');
 const {runtimeDatabaseId:r,adapterDatabaseId:a,workerName,databaseName,compatibilityDate,dailyLimit,guardHostname}=input;
 if(typeof r!=='string'||typeof a!=='string'||!uuid.test(r)||!uuid.test(a)||r.toLowerCase()===a.toLowerCase())throw Error('Distinct real D1 database IDs required');
 if(typeof workerName!=='string'||typeof databaseName!=='string'||!name.test(workerName)||!name.test(databaseName))throw Error('Invalid resource name');
 if(typeof compatibilityDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(compatibilityDate)||new Date(compatibilityDate).toISOString().slice(0,10)!==compatibilityDate)throw Error('Invalid compatibility date');
 if(!Number.isInteger(dailyLimit)||dailyLimit<1||dailyLimit>1000)throw Error('Invalid approved daily limit');
 if(typeof guardHostname!=='string'||guardHostname.length>253||! /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2,}[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(guardHostname))throw Error('Explicit dedicated guard hostname required');
 return {name:workerName,main:'guard-worker.mjs',compatibility_date:compatibilityDate,workers_dev:false,preview_urls:false,routes:[{pattern:guardHostname,custom_domain:true}],d1_databases:[{binding:'RENDER_RUNTIME_LEDGER',database_name:databaseName,database_id:r.toLowerCase(),migrations_dir:'migrations'}],vars:{RENDER_RUNTIME_DAILY_CALL_LIMIT:String(dailyLimit)}};
}
// This checks the shape and consistency of supplied evidence, not its provenance.
export function validateDeployment(input){
 const blockers=[];if(!input||typeof input!=='object')return {ready:false,blockers:['missing evidence'],authority:'reported-only'};
 if(typeof input.expectedSha!=='string'||!sha.test(input.expectedSha)||input.observedSha!==input.expectedSha)blockers.push('commit mismatch');
 if(input.deployStatus!=='live')blockers.push('deployment not live');
 if(input.healthStatus!==200)blockers.push('health not confirmed');
 if(input.fingerprintVerified!==true)blockers.push('fingerprint not confirmed');
 if(input.aiEnabled!==false||input.mediaEnabled!==false)blockers.push('staging execution flags not off');
 return {ready:blockers.length===0,blockers,authority:'reported-only'};
}
