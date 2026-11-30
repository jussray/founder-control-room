const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function summarizeCI(project,payload){
 if(!['FCR','Muse'].includes(project)||!exact(payload,['checks'])||!Array.isArray(payload.checks)||payload.checks.length<1||payload.checks.length>200)throw Error('Invalid CI job');
 const result={total:payload.checks.length,success:0,failure:0,pending:0,skipped:0};const seen=new Set();
 for(const check of payload.checks){if(!exact(check,['name','status'])||typeof check.name!=='string'||! /^[A-Za-z0-9_. -]{1,100}$/.test(check.name)||seen.has(check.name)||!['success','failure','pending','skipped'].includes(check.status))throw Error('Invalid CI check');seen.add(check.name);result[check.status]++;}
 return {...result,gate:result.success===result.total?'reported-pass':'blocked'};
}
