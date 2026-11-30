import {summarizeCI} from './operations.mjs';
import {executeOnRender,executeJobOnRender} from './render-adapter.mjs';
export const projects=Object.freeze(['FCR','Chief','SOL','Muse','StoryEngine','MakeVideo','MakeImage','TruthWeaver','PromptOS']);
const first=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const time=()=>Math.floor(Date.now()/1000);
function validate(j){
 if(!j||typeof j.id!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(j.id)||!projects.includes(j.project))throw Error('Invalid job identity');
 if(j.operation==='ci-summary'){summarizeCI(j.project,j.payload);return;}
 if(j.operation!=='fingerprint'||!j.payload||Object.keys(j.payload).length!==1||typeof j.payload.artifact!=='string'||! /^[A-Za-z0-9_.:-]{1,128}$/.test(j.payload.artifact))throw Error('Unsupported job or invalid non-sensitive artifact identifier');
}
export function getJob(db,id){return first(db,'SELECT * FROM render_jobs WHERE id=?',id);}
export async function enqueue(db,j,now=time()){
 validate(j);const payload=JSON.stringify(j.payload);
 const row=await first(db,`INSERT INTO render_jobs(id,project,operation,payload,status,available_at,created_at,updated_at) VALUES(?,?,?,?,'queued',?,?,?) ON CONFLICT(id) DO NOTHING RETURNING *`,j.id,j.project,j.operation,payload,now,now,now);
 if(row)return row;const old=await getJob(db,j.id);if(!old||old.project!==j.project||old.operation!==j.operation||old.payload!==payload)throw Error('Job identity conflict');return old;
}
export async function claim(db,now=time(),leaseSeconds=90){
 if(!Number.isSafeInteger(leaseSeconds)||leaseSeconds<1)throw Error('Invalid lease');
 // Terminalize abandoned final attempts; one row per call keeps work bounded.
 await first(db,`UPDATE render_jobs SET status='failed',lease_token=NULL,lease_until=NULL,updated_at=? WHERE id=(SELECT id FROM render_jobs WHERE status='running' AND lease_until<=? AND attempts>=3 LIMIT 1) RETURNING id`,now,now);
 return first(db,`UPDATE render_jobs SET status='running',attempts=attempts+1,lease_token=?,lease_until=?,updated_at=? WHERE id=(SELECT id FROM render_jobs WHERE attempts<3 AND ((status='queued' AND available_at<=?) OR (status='running' AND lease_until<=?)) ORDER BY created_at,id LIMIT 1) RETURNING *`,crypto.randomUUID(),now+leaseSeconds,now,now,now);
}
export async function finish(db,j,result,now=time()){
 if(result.ok&&!/^[a-f0-9]{64}$/.test(result.fingerprint||''))throw Error('Invalid result digest');
 return first(db,`UPDATE render_jobs SET status=CASE WHEN ?=1 THEN 'succeeded' WHEN attempts>=3 THEN 'failed' ELSE 'queued' END,fingerprint=?,result_json=?,available_at=?,lease_token=NULL,lease_until=NULL,updated_at=? WHERE id=? AND status='running' AND lease_token=? AND lease_until>? RETURNING *`,result.ok?1:0,result.ok?result.fingerprint:null,result.ok&&result.result?JSON.stringify(result.result):null,now+Math.min(60,2**j.attempts),now,j.id,j.lease_token,now);
}
// Invoke only inside an authorized backend or scheduled Worker; never expose as a public route.
export async function runNext(db,env,{now=time,adapterOptions={}}={}){
 if(env.RENDER_ENABLED!=='true')return null;const j=await claim(db,now(),90);if(!j)return null;
 let result;try{const payload=JSON.parse(j.payload);validate({...j,payload});const options={...adapterOptions,timeoutMs:30000};const r=j.operation==='ci-summary'?await executeJobOnRender({...j,payload},env,options):await executeOnRender({project:j.project,artifact:payload.artifact},env,options);result={ok:true,fingerprint:r.fingerprint,result:r.result};}catch{result={ok:false};}
 return finish(db,j,result,now());
}
