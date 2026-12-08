import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

// FCR read-only reconciliation. Never PUT an existing ruleset without a provider-side
// atomic precondition; GitHub currently offers no documented CAS for this endpoint.
export const CONTRACT = 'fcr/jussco-ruleset-preflight@v1';
export const REPOSITORY = 'jussray/jussray';
export const RULESETS = Object.freeze({ Governance: 26857902, Production: 26428639 });
export const PROTECTED_REFS = Object.freeze([
  'refs/heads/main', 'refs/heads/Production', 'refs/heads/releases', 'refs/heads/Deployed',
]);
const SHA40 = /^[a-f\d]{40}$/i;
export const REQUIRED_CONTEXTS = Object.freeze([
  'Independent Review Evidence', 'Review Gate Unit Tests',
  'Juss & Co Site Browser Proof', 'Repo Reality / exact-head',
]);
const GITHUB_ACTIONS = 15368;

// A native GitHub UI signal is distinct from FCR in-app merge authority.
export function founderNativeReview({head, timeline, runs, autoMerge}) {
  if (!SHA40.test(head || '') || !Array.isArray(timeline) || !Array.isArray(runs))
    return {ok:false,via:null};
  const times = runs.filter(r => r?.head_sha === head && r?.event === 'pull_request')
    .map(r => Date.parse(r.created_at)).filter(Number.isFinite);
  if (!times.length) return {ok:false,via:null};
  let cutoff = Math.min(...times);
  for (const e of timeline) {
    if (e?.event === 'head_ref_force_pushed') {
      const at = Date.parse(e.created_at);
      if (!Number.isFinite(at)) return {ok:false,via:null};
      cutoff = Math.max(cutoff, at);
    }
  }
  let accepted = false;
  let last = null;
  for (const e of [...timeline].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at))) {
    const at = Date.parse(e?.created_at);
    const kind = /^auto_(?:merge|squash|rebase)_(enabled|disabled)$/.exec(e?.event || '');
    if (!kind) continue;
    // Any disable withdraws the queue; an untrusted enable cannot establish it.
    if (!Number.isFinite(at)) return {ok:false,via:null};
    if (kind[1] === 'disabled') { accepted = false; last = null; continue; }
    accepted = at >= cutoff && e.actor?.login?.toLowerCase() === 'jussray'
      && e.performed_via_github_app === null;
    last = accepted ? e.created_at : null;
  }
  return accepted && autoMerge?.enabled_by?.login?.toLowerCase() === 'jussray'
    ? {ok:true,via:'founder-auto-merge',at:last} : {ok:false,via:null};
}
const fail = message => { throw new Error('JUSSCO_RULESET_PREFLIGHT_BLOCKED: ' + message); };
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (isObject(value)) return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  return value;
}
function snapshot(raw, name) {
  if (!isObject(raw) || raw.id !== RULESETS[name] || raw.name !== name
    || raw.source !== REPOSITORY || raw.target !== 'branch' || !['active','disabled','evaluate'].includes(raw.enforcement))
    fail('untrusted ' + name + ' identity or enforcement');
  const refs = raw.conditions?.ref_name;
  if (!Array.isArray(refs?.include) || !Array.isArray(refs.exclude)
    || !Array.isArray(raw.rules) || !Array.isArray(raw.bypass_actors))
    fail(name + ' has incomplete provider readback');
  if (new Set(refs.include).size !== refs.include.length || new Set(refs.exclude).size !== refs.exclude.length)
    fail(name + ' has duplicate ref selectors');
  for (const type of ['pull_request', 'required_status_checks']) {
    if (raw.rules.filter(r => r?.type === type).length !== 1)
      fail(name + ' needs exactly one ' + type + ' rule');
  }
  const pull = raw.rules.find(r => r.type === 'pull_request');
  const status = raw.rules.find(r => r.type === 'required_status_checks');
  const checks = status.parameters?.required_status_checks;
  if (!Array.isArray(checks) || checks.some(x => typeof x?.context !== 'string' || !x.context))
    fail(name + ' has unverified required check definitions');
  if (new Set(checks.map(x => x.context)).size !== checks.length)
    fail(name + ' has duplicate required checks');
  return {
    id:raw.id, name, enforcement:raw.enforcement, fingerprint:createHash('sha256').update(JSON.stringify(canonical(raw))).digest('hex'),
    updatedAt:raw.updated_at ?? null, include:[...refs.include], exclude:[...refs.exclude],
    approvals:pull.parameters?.required_approving_review_count,
    codeOwner:pull.parameters?.require_code_owner_review,
    lastPush:pull.parameters?.require_last_push_approval,
    resolveThreads:pull.parameters?.required_review_thread_resolution,
    strict:status.parameters?.strict_required_status_checks_policy === true,
    checks:checks.map(x => ({ context:x.context, integration_id:x.integration_id ?? null })),
    bypassActors:raw.bypass_actors.length,
    creation:raw.rules.some(x => x.type === 'creation'),
    forcePushProtection:raw.rules.some(x => x.type === 'non_fast_forward'),
    deletionProtection:raw.rules.some(x => x.type === 'deletion'),
    deployments:raw.rules.find(x => x.type === 'required_deployments')
      ?.parameters?.required_deployment_environments?.length ?? 0,
    ruleTypes:raw.rules.map(x => x.type),
  };
}
export function planJusscoRulesetPreflight(input) {
  const { governance, production, mainSha, prHeadSha, prBaseSha, prState, prAuthor, reviews, prNumber, draft, timeline, runs, autoMerge } = input;
  if (!Number.isSafeInteger(prNumber) || prNumber < 1) fail('explicit PR number required');
  if (![mainSha, prHeadSha, prBaseSha].every(x => typeof x === 'string' && SHA40.test(x)))
    fail('main and pull request identity must have exact provider SHAs');
  if (prState !== 'open' || draft !== false || prBaseSha !== mainSha)
    fail('PR is not open and ready against the live main SHA');
  if (typeof prAuthor !== 'string' || !prAuthor || !Array.isArray(reviews))
    fail('PR author and live reviewer readback are mandatory');
  const gov = snapshot(governance, 'Governance');
  const prod = snapshot(production, 'Production');
  if (!gov.include.some(x => x === 'refs/heads/main' || x === '~DEFAULT_BRANCH') || gov.exclude.length)
    fail('Governance branch scope drift requires manual review');
  const included = new Set(prod.include);
  if (prod.exclude.length || prod.include.some(x => x !== '~ALL' && !PROTECTED_REFS.includes(x))
    || PROTECTED_REFS.some(x => !included.has(x)))
    fail('Production has unexpected branch selectors; do not widen or narrow automatically');
  const latest = new Map();
  for (const review of reviews) {
    if (!isObject(review) || typeof review.user?.login !== 'string' || typeof review.state !== 'string')
      fail('invalid provider review readback');
    if (!Number.isFinite(Date.parse(review.submitted_at || '')))
      fail('review submission timestamp missing');
    const login = review.user.login.toLowerCase();
    const prev = latest.get(login);
    if (!prev || Date.parse(review.submitted_at) >= Date.parse(prev.submitted_at)) latest.set(login,review);
  }
  const independent = [...latest.values()].filter(r => r.state === 'APPROVED'
    && r.commit_id === prHeadSha && r.user.login.toLowerCase() !== prAuthor.toLowerCase()
    && r.user.type === 'User');
  const issues = [];
  const founder = founderNativeReview({head:prHeadSha,timeline,runs,autoMerge});
  if (!independent.length && !founder.ok) issues.push('EXACT_HEAD_INDEPENDENT_HUMAN_REVIEW_MISSING');
  if ([...latest.values()].some(r => r.state === 'CHANGES_REQUESTED' && r.user.type === 'User' && r.user.login.toLowerCase() !== prAuthor.toLowerCase())) issues.push('UNRESOLVED_INDEPENDENT_CHANGES_REQUESTED');
  for (const rule of [gov,prod]) {
    if (rule.enforcement !== 'active') issues.push(rule.name.toUpperCase()+'_ENFORCEMENT_NOT_ACTIVE');
    if (rule.enforcement === 'active' && (rule.approvals !== 0 || rule.codeOwner !== false || rule.lastPush !== false)) issues.push(rule.name.toUpperCase()+'_REDUNDANT_NATIVE_APPROVAL_POLICY');
    if (rule.enforcement === 'active' && rule.resolveThreads !== true) issues.push(rule.name.toUpperCase()+'_REVIEW_THREAD_RESOLUTION_MISSING');
  }
  if (!gov.strict) issues.push('GOVERNANCE_STRICT_STATUS_CHECKS_DISABLED');
  const activeSecurity = [gov,prod].filter(r => r.enforcement === 'active' && r.bypassActors === 0);
  const strictChecks = activeSecurity.filter(r => r.strict).flatMap(r => r.checks);
  for (const context of REQUIRED_CONTEXTS) if (!strictChecks.some(c => c.context === context && c.integration_id === GITHUB_ACTIONS))
    issues.push('NON_BYPASSABLE_REQUIRED_CHECK_MISSING:'+context);
  if (!activeSecurity.some(r=>r.forcePushProtection)) issues.push('NON_BYPASSABLE_FORCE_PUSH_PROTECTION_MISSING');
  if (!activeSecurity.some(r=>r.deletionProtection)) issues.push('NON_BYPASSABLE_DELETION_PROTECTION_MISSING');
  if (prod.include.includes('~ALL')) issues.push('PRODUCTION_ALL_BRANCH_CREATION_LOCKOUT_RISK');
  if (!prod.forcePushProtection) issues.push('PRODUCTION_FORCE_PUSH_PROTECTION_MISSING');
  if (prod.bypassActors) issues.push('PRODUCTION_BYPASS_ACTORS_REQUIRE_INDEPENDENT_REVIEW');
  if (!gov.forcePushProtection || !gov.deletionProtection || !prod.deletionProtection)
    issues.push('PROTECTED_BRANCH_BASELINE_INCOMPLETE');
  if (!prod.strict || !prod.checks.length) issues.push('PRODUCTION_REQUIRED_CHECKS_INCOMPLETE');
  return {
    contract:CONTRACT, repository:REPOSITORY,
    candidate:{mainSha,prNumber,prHeadSha,prBaseSha,independentHumanReviewCount:independent.length,founderNativeReview:founder},
    observations:{governance:gov,production:prod}, issues,
    actionOrder:[
      'Verify check producer integration IDs and branch coverage before adding contexts',
      'Narrow Production ~ALL to the four approved protected ref selectors; preserve every other rule',
      'Review bypass actor purpose before changing the bypass list',
      'Strengthen Governance checks without removing existing integrations or required deployments',
      'Preserve the founder native auto-merge signal on the exact head; no additional approving review; keep deterministic in-app review separate',
      'Get fresh GitHub administrator readback after separately authorized changes',
    ],
    authority:{observationOnly:true,providerMutationAuthority:false,mergeAuthority:false,deployAuthority:false},
    disposition:issues.length ? 'BLOCKED_PROVIDER_ATOMIC_PRECONDITION_UNAVAILABLE' : 'NO_CHANGE_REQUIRED',
    mutation:null,
  };
}
export async function collectJusscoRulesetPreflight({ token, prNumber, request=fetch }) {
  if (!Number.isSafeInteger(prNumber) || prNumber < 1) fail('explicit PR number required');
  if (typeof token !== 'string' || !token.trim()) fail('trusted GitHub read credential unavailable');
  const paths = [
    '/rulesets/26857902', '/rulesets/26428639', '/branches/main',
    '/pulls/'+prNumber, '/pulls/'+prNumber+'/reviews?per_page=100',
  ];
  const get = async path => {
    const result = await request('https://api.github.com/repos/' + REPOSITORY + path, {
      method:'GET', headers:{
        Accept:'application/vnd.github+json', Authorization:'Bearer ' + token,
        'X-GitHub-Api-Version':'2022-11-28',
      },
    });
    if (!result.ok) fail('GitHub readback unavailable at ' + path.split('?')[0] + ': HTTP ' + result.status);
    return result.json();
  };
  const [governance,production,main,pr,reviews] = await Promise.all(paths.map(get));
  if (reviews.length === 100) fail('review list may be truncated; pagination required before assessment');
  if (!Array.isArray(reviews) || !SHA40.test(pr.head?.sha || '') || pr.base?.repo?.full_name !== REPOSITORY || pr.base?.ref !== 'main') fail('PR identity or review readback incomplete');
  const timeline=[];
  for (let page=1; page<=10; page++) {
    const batch=await get('/issues/'+prNumber+'/timeline?per_page=100&page='+page);
    if (!Array.isArray(batch)) fail('invalid timeline readback');
    timeline.push(...batch);
    if (batch.length<100) break;
    if (page===10) fail('timeline pagination exceeded');
  }
  const runs=await get('/actions/runs?event=pull_request&head_sha='+pr.head.sha+'&per_page=100');
  if (!Array.isArray(runs.workflow_runs) || runs.total_count !== runs.workflow_runs.length) fail('exact-head run inventory incomplete');
  const latest=await get('/pulls/'+prNumber);
  const latestMain=await get('/branches/main');
  if (latest.head?.sha!==pr.head.sha || latest.base?.sha!==pr.base?.sha || latest.state!==pr.state || latest.draft!==pr.draft || latestMain.commit?.sha!==main.commit?.sha || JSON.stringify(latest.auto_merge)!==JSON.stringify(pr.auto_merge))
    fail('candidate or review authority changed during readback');
  return planJusscoRulesetPreflight({
    governance,production,mainSha:main.commit?.sha,prHeadSha:pr.head?.sha,
    prBaseSha:pr.base?.sha,prState:pr.state,prAuthor:pr.user?.login,reviews,
    prNumber,draft:pr.draft,timeline,runs:runs.workflow_runs,autoMerge:pr.auto_merge,
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args=process.argv.slice(2).filter(a=>a!=='--read-only');
    if (args.length!==2 || args[0]!=='--pr' || !/^\d+$/.test(args[1]))
      fail('use --read-only --pr <number>; no write operation is supported');
    const report = await collectJusscoRulesetPreflight({token:process.env.GITHUB_TOKEN,prNumber:Number(args[1])});
    process.stdout.write(JSON.stringify(report,null,2) + '\n');
    if (report.issues.length) process.exitCode = 2;
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : 'GitHub preflight failed') + '\n');
    process.exitCode = 2;
  }
}
