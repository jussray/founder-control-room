import { createHash } from 'node:crypto';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const THRESHOLD = 0.85;
type Row = Record<string, unknown>;
function record(value: unknown, keys: string[], label: string): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(label + ' must be an object');
  const row = value as Row;
  if (Object.keys(row).some(k => !keys.includes(k)) || keys.some(k => !(k in row))) throw new Error(label + ' fields invalid');
  return row;
}
function isDenseArray(value: unknown): value is unknown[] {
  if (!Array.isArray(value)) return false;
  for (let i = 0; i < value.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) return false;
  }
  return true;
}
function unitVector(value: unknown, expected?: number): number[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 512 || !isDenseArray(value) || (expected !== undefined && value.length !== expected) ||
    value.some(v => typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1)) {
    throw new Error('embedding vector invalid');
  }
  const vector = value as number[];
  const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
  if (norm < 1e-12) throw new Error('embedding vector must be nonzero');
  return vector.map(v => v / norm);
}

/** Scores caller-provided, exact-text-bound embeddings, not provider-authenticated model results.
 * Never grants clearance or invokes a model. The prior record list is separately validated by the planner.
 */
export function reviewJPromptOSSemanticFreshness(thesis: string, history: unknown, evidence?: unknown) {
  const base = {evidenceClass:'CALLER_SUPPLIED_UNVERIFIED',authorizing:false,threshold:THRESHOLD} as const;
  if (evidence === undefined) return {...base,status:'UNVERIFIED' as const,model:null,evidenceHash:null,comparisons:[]};
  if (!Array.isArray(history) || history.length < 1 || history.length > 15 || !isDenseArray(history)) throw new Error('semantic history must contain 1 to 15 posts');
  const row = record(evidence,['model','candidate','prior'],'semantic evidence');
  if (typeof row.model !== 'string' || !/^[A-Za-z0-9._:/-]{1,80}$/.test(row.model) || /(?:sk-|token|secret|password|key)/i.test(row.model)) throw new Error('semantic model label invalid');
  const candidate = record(row.candidate,['thesisSha256','vector'],'candidate');
  if (candidate.thesisSha256 !== hash(thesis.trim())) throw new Error('candidate thesis binding mismatch');
  const vector = unitVector(candidate.vector);
  if (!Array.isArray(row.prior) || row.prior.length !== history.length || !isDenseArray(row.prior)) throw new Error('semantic history coverage mismatch');
  const posts = history.map(p => record(p,['thesis','publicPostUrl'],'history'));
  if (new Set(posts.map(p=>p.publicPostUrl)).size !== posts.length) throw new Error('semantic history duplicate URL');
  const matches = new Set<string>();
  const comparisons = row.prior.map(p => {
    const prior = record(p,['publicPostUrl','thesisSha256','vector'],'prior embedding');
    if (typeof prior.publicPostUrl !== 'string' || matches.has(prior.publicPostUrl)) throw new Error('semantic history duplicate or invalid URL');
    const post = posts.find(h => h.publicPostUrl === prior.publicPostUrl);
    if (!post || typeof post.thesis !== 'string' || prior.thesisSha256 !== hash(post.thesis.trim())) throw new Error('prior thesis binding mismatch');
    matches.add(prior.publicPostUrl);
    const v = unitVector(prior.vector,vector.length);
    const similarity = Math.max(-1,Math.min(1,vector.reduce((sum,n,i)=>sum+n*v[i],0)));
    return {publicPostUrl:prior.publicPostUrl,similarity};
  });
  return {...base,status:comparisons.some(x=>x.similarity>=THRESHOLD)?'ADVISORY_MATCH' as const:'ADVISORY_NO_MATCH' as const,
    model:row.model,evidenceHash:hash(JSON.stringify(evidence)),comparisons};
}
