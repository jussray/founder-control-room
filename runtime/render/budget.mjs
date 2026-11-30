import {validateDraft} from './provider.mjs';
const first=(db,q,...args)=>db.prepare(q).bind(...args).first();
const timestamp=()=>Math.floor(Date.now()/1000);
function checkTime(now){if(!Number.isSafeInteger(now)||now<0)throw Error('Invalid timestamp');}
export function getAttempt(db,id){return first(db,'SELECT * FROM render_ai_attempts WHERE id=?',id);}
export async function reserveAttempt(db,job,limit,now=timestamp()){
 if(!db||typeof db.prepare!=='function')throw Error('Durable AI attempt ledger required');
 if(typeof limit!=='string'||! /^(?:[1-9][0-9]{0,2}|1000)$/.test(limit))throw Error('Invalid daily AI call limit');
 validateDraft(job);return reserveIdentity(db,job,limit,now);
}
export async function reserveIdentity(db,job,limit,now=timestamp()){
 if(!db||typeof db.prepare!=='function')throw Error('Durable AI attempt ledger required');
 if(typeof limit!=='string'||! /^(?:[1-9][0-9]{0,2}|1000)$/.test(limit))throw Error('Invalid daily AI call limit');
 if(!['FCR','Chief','SOL','Muse','StoryEngine','TruthWeaver','PromptOS'].includes(job?.project))throw Error('Invalid project');
 checkTime(now);
 if(typeof job.id!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(job.id))throw Error('Invalid request ID');
 const day=Math.floor(now/86400);
 const row=await first(db,`INSERT INTO render_ai_attempts(id,project,utc_day,status,created_at,updated_at)
 SELECT ?,?,?,'reserved',?,? WHERE (SELECT count(*) FROM render_ai_attempts WHERE utc_day=?) < ?
 ON CONFLICT(id) DO NOTHING RETURNING *`,job.id,job.project,day,now,now,day,Number(limit));
 if(!row)throw Error('Duplicate request or daily AI call limit reached');return row;
}
export async function recordOutcome(db,id,status,usage,now=timestamp()){
 checkTime(now);
 if(!['completed','unconfirmed'].includes(status))throw Error('Invalid attempt status');
 if(status==='completed'&&(!Number.isSafeInteger(usage?.input_tokens)||usage.input_tokens<0||!Number.isSafeInteger(usage?.output_tokens)||usage.output_tokens<0||usage.output_tokens>512))throw Error('Invalid usage');
 if(status==='unconfirmed'&&usage!==null)throw Error('Unconfirmed usage must be null');
 return first(db,`UPDATE render_ai_attempts SET status=?,input_tokens=?,output_tokens=?,updated_at=? WHERE id=? AND status='reserved' RETURNING *`,status,usage?.input_tokens??null,usage?.output_tokens??null,now,id);
}
