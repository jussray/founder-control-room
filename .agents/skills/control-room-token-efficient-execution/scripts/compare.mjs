import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const fail = name => { throw new Error(`Invalid ${name}`); };
function fields(x, keys) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).length !== keys.length || keys.some(k => !Object.hasOwn(x,k))) fail('fields');
}
function id(x, name) { if (typeof x !== 'string' || !/^[A-Za-z0-9._:@/-]{1,128}$/.test(x)) fail(name); }
function count(x, name) { if (!Number.isSafeInteger(x) || x < 0) fail(name); }
function sum(xs) { const n=xs.reduce((a,b)=>a+b,0); count(n,'aggregate'); return n; }
function quantile(xs,p) { if (!xs.length) return null; const s=[...xs].sort((a,b)=>a-b); return s[Math.ceil(p*s.length)-1]; }
function summary(rows) {
  const accepted = rows.filter(r=>r.success && r.quality_pass && r.mandatory_gates_pass);
  const tokens_total=sum(rows.flatMap(r=>r.attempts.map(a=>a.tokens)));
  return {tasks:rows.length, accepted:accepted.length, incomplete:rows.length-accepted.length,
    success_rate:rows.filter(r=>r.success).length/rows.length,
    quality_pass_rate:rows.filter(r=>r.quality_pass).length/rows.length,
    mandatory_gates_pass_rate:rows.filter(r=>r.mandatory_gates_pass).length/rows.length,
    attempts:sum(rows.map(r=>r.attempts.length)), tokens_total,
    tokens_per_accepted:accepted.length?tokens_total/accepted.length:null,
    elapsed_total_ms:sum(rows.map(r=>r.elapsed_ms)),
    first_useful_observed:rows.filter(r=>r.first_useful_ms!==null).length,
    first_useful_median_ms:quantile(rows.flatMap(r=>r.first_useful_ms===null?[]:[r.first_useful_ms]),.5),
    first_useful_p95_ms:quantile(rows.flatMap(r=>r.first_useful_ms===null?[]:[r.first_useful_ms]),.95),
    completion_median_ms:quantile(accepted.map(r=>r.elapsed_ms),.5),
    completion_p95_ms:quantile(accepted.map(r=>r.elapsed_ms),.95)};
}
function saving(base, candidate) { return base>0 && candidate!==null ? (base-candidate)/base*100 : null; }
export function compare(x) {
  fields(x,['source','task_class','fixture_revision','rubric_revision','cache_state','conditions_revision','baseline','candidate','tasks']);
  if (!['synthetic','observed'].includes(x.source)) fail('source');
  for (const k of ['task_class','fixture_revision','rubric_revision','conditions_revision']) id(x[k],k);
  if (!['cold','warm'].includes(x.cache_state)) fail('cache_state');
  for (const v of ['baseline','candidate']) {
    fields(x[v],['provider','model_version','skill_revision']);
    for(const k of ['provider','model_version','skill_revision']) id(x[v][k],k);
  }
  if (!Array.isArray(x.tasks)||!x.tasks.length) fail('tasks');
  const pairs=new Map();
  for(const r of x.tasks) {
    fields(r,['pair_id','variant','attempts','elapsed_ms','first_useful_ms','success','quality_pass','mandatory_gates_pass']);
    id(r.pair_id,'pair_id'); if(!['baseline','candidate'].includes(r.variant)) fail('variant');
    count(r.elapsed_ms,'elapsed_ms');
    if(r.first_useful_ms!==null){count(r.first_useful_ms,'first_useful_ms');if(r.first_useful_ms>r.elapsed_ms)fail('first_useful_ms');}
    for(const k of ['success','quality_pass','mandatory_gates_pass']) if(typeof r[k]!=='boolean')fail(k);
    if(r.success&&r.quality_pass&&r.mandatory_gates_pass&&r.first_useful_ms===null)fail('first_useful_ms');
    if(!Array.isArray(r.attempts)||!r.attempts.length)fail('attempts');
    for(const a of r.attempts){fields(a,['tokens']);count(a.tokens,'tokens');}
    const pair=pairs.get(r.pair_id)??new Set();if(pair.has(r.variant))fail('duplicate pair variant');pair.add(r.variant);pairs.set(r.pair_id,pair);
  }
  if([...pairs.values()].some(p=>p.size!==2))fail('unmatched pair');
  const baseline=summary(x.tasks.filter(r=>r.variant==='baseline'));
  const candidate=summary(x.tasks.filter(r=>r.variant==='candidate'));
  const comparable=baseline.accepted===pairs.size&&candidate.accepted===pairs.size;
  return {synthetic:x.source==='synthetic',evidence:'input-reported; not independently verified',pair_count:pairs.size,
    comparison_type:x.baseline.provider===x.candidate.provider&&x.baseline.model_version===x.candidate.model_version?'within-model':'cross-model-or-provider',
    baseline,candidate,all_pairs_accepted:comparable,
    token_savings_pct:comparable?saving(baseline.tokens_per_accepted,candidate.tokens_per_accepted):null,
    completion_latency_savings_pct:comparable?saving(baseline.elapsed_total_ms,candidate.elapsed_total_ms):null,
    promotion_authorized:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{if(process.argv.length!==3)fail('usage: node compare.mjs input.json');console.log(JSON.stringify(compare(JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2));}
  catch{console.error('Invalid or incomplete benchmark input; no comparison emitted.');process.exitCode=1;}
}
