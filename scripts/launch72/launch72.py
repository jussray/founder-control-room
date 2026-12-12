#!/usr/bin/env python3
"""Read-only portfolio audit and three-day release triage. Never deploys or merges."""
import argparse, concurrent.futures, datetime, json, os, pathlib, re, sys, urllib.request, urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent
FAIL = {'failure','startup_failure','timed_out','action_required','cancelled','stale'}

def inventory():
    return json.loads((ROOT/'inventory.json').read_text())

def classify(sha, runs):
    relevant = [r for r in runs if sha and r.get('head_sha') == sha]
    if not relevant: return 'none'
    values = [r.get('conclusion') for r in relevant]
    if any(r.get('status') == 'completed' and r.get('conclusion') in FAIL for r in relevant):
        return 'fail'
    if any(r.get('status') != 'completed' or r.get('conclusion') is None for r in relevant):
        return 'pending'
    if any(v not in {'success', 'skipped'} for v in values):
        return 'unknown'
    if all(v == 'success' for v in values): return 'pass'
    if all(v == 'skipped' for v in values): return 'skipped'
    return 'mixed'

def gate(sha, runs, required, complete=True):
    blockers = []
    if not valid_sha(sha): blockers.append('invalid or missing full head SHA')
    if complete is not True: blockers.append('incomplete GitHub query')
    if not required or len(set(required)) != len(required):
        blockers.append('required workflow inventory missing or ambiguous')
    if any(r.get('head_sha') != sha for r in runs):
        blockers.append('mixed or missing exact head SHA')
    ids = [r.get('id') for r in runs]
    if any(type(i) is not int or i <= 0 for i in ids) or len(set(ids)) != len(ids):
        blockers.append('duplicate or missing workflow run identity')
    if classify(sha, runs) != 'pass': blockers.append('exact-head evidence not clean')
    for name in required:
        matches = [r for r in runs if r.get('head_sha') == sha and r.get('name') == name]
        if len(matches) != 1 or matches[0].get('status') != 'completed' or matches[0].get('conclusion') != 'success':
            blockers.append(f'required workflow lacks unique completed success: {name}')
    return {'ci_candidate': not blockers, 'release_authorized':False,
            'ci_blockers':blockers, 'release_gates_unverified':['required check authority','deployed SHA','live authentication and access','applicable payments and data integrity','rollback and monitoring','applicable safety/privacy and distribution approval','founder approval']}

def valid_sha(sha):
    return isinstance(sha, str) and re.fullmatch(r'[0-9a-f]{40}', sha) is not None

def plan(rows):
    queues = {'repair_or_reconcile':[], 'restore_evidence':[], 'runtime_verification':[]}
    seen = set()
    for row in rows:
        name = row['repo']
        if not isinstance(name, str) or not re.fullmatch(r'[A-Za-z0-9_.-]+', name):
            raise ValueError('invalid repository identity')
        if name.casefold() in seen:
            raise ValueError('duplicate repository identity')
        seen.add(name.casefold())
        state = row.get('status','unknown')
        k = ('runtime_verification' if state == 'pass' and row.get('ci_candidate') is True
             else 'restore_evidence' if state in {'pass','skipped','none','pending','mixed'}
             else 'repair_or_reconcile')
        queues[k].append(name)
    return {'target':'2026-12-08','queues':queues,'release_authorized':False,
            'target_is_estimate':True}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def api(path, token):
    headers = {'Accept':'application/vnd.github+json','User-Agent':'launch72-readonly','X-GitHub-Api-Version':'2022-11-28'}
    if token: headers['Authorization'] = 'Bearer '+token
    req = urllib.request.Request('https://api.github.com'+path,headers=headers)
    with urllib.request.build_opener(NoRedirect()).open(req, timeout=25) as response:
        return json.load(response)

def audit(row, token):
    name = row['repo']
    if not re.fullmatch(r'[A-Za-z0-9_.-]+',name): raise ValueError('invalid repo name')
    base = '/repos/jussray/'+name
    try:
        sha = api(base+'/commits/main',token)['sha']
        runs, complete = provider_records(
            base+'/actions/runs', 'workflow_runs', {'branch':'main','head_sha':sha},
            token, sha)
        # Double-read the ref; neither old successes nor racing heads qualify.
        complete = complete and api(base+'/commits/main',token)['sha'] == sha
        evidence=[{k:r.get(k) for k in ('id','name','head_sha','status','conclusion','html_url','created_at')} for r in runs]
        status=classify(sha,evidence) if complete else 'unknown'
        return {'repo':name,'head_sha':sha,'status':status,'complete':complete,'runs':evidence,
                **gate(sha,evidence,row.get('proposed_required_workflows',[]),complete)}
    except Exception as exc:
        # Do not print response bodies, authentication headers, or secrets.
        return {'repo':name,'status':'unknown','complete':False,'error':type(exc).__name__, 'ci_candidate':False,'release_authorized':False}

def provider_records(endpoint, key, filters, token, sha):
    rows, ids, declared = [], set(), None
    for page in range(1, 4):
        q = urllib.parse.urlencode(dict(filters, per_page=100, page=page))
        data = api(endpoint+'?'+q, token)
        batch, total = data[key], data['total_count']
        if type(total) is not int or total < 0 or total > 300 or not isinstance(batch, list):
            return rows, False
        if declared is not None and declared != total:
            return rows, False
        declared = total
        for r in batch:
            if (not isinstance(r, dict) or type(r.get('id')) is not int or r['id'] <= 0
                    or r['id'] in ids or r.get('head_sha') != sha):
                return rows, False
            ids.add(r['id'])
            rows.append(r)
        if len(rows) == declared: return rows, True
        if len(rows) > declared or len(batch) != 100: return rows, False
    return rows, False

EXPIRY = datetime.datetime(2026, 12, 9, 5, tzinfo=datetime.timezone.utc)

def required_branch_checks(rules, classic):
    # List rules for a branch omits disabled/evaluate rules. Merge classic
    # constraints with active ruleset constraints; never infer missing scopes.
    if not isinstance(rules, list) or not isinstance(classic, dict):
        raise ValueError('malformed protection readback')
    required = set()
    for rule in rules:
        if rule.get('type') == 'required_status_checks':
            checks = rule['parameters']['required_status_checks']
            if not isinstance(checks, list) or not checks:
                raise ValueError('empty required-status rule')
            for check in checks:
                required.add((check['context'], check.get('integration_id')))
    core = classic.get('required_status_checks')
    if core:
        checks = core.get('checks', [])
        names = {x['context'] for x in checks}
        required.update((x['context'], x.get('app_id')) for x in checks)
        required.update((name, None) for name in set(core.get('contexts', [])) - names)
    if not required or any(not n or type(a) is not int or a <= 0 for n,a in required):
        raise ValueError('missing required checks or unpinned GitHub App')
    return required

def preflight(repo, sha, token, now=None):
    # Exit-zero means the existing protected lane may re-evaluate the release,
    # not that a deployment is authorized. No remote write methods exist.
    out = {'repo':repo, 'head_sha':sha, 'protected_lane_handoff':False,
           'release_authorized':False, 'blockers':[],'required_check_run_ids':[]}
    now = now or datetime.datetime.now(datetime.timezone.utc)
    if now >= EXPIRY:
        out['blockers'].append('temporary preflight expired'); return out
    if not valid_sha(sha) or not token or not any(
        x['repo'] == repo for x in inventory()):
        out['blockers'].append('inventory repository, exact SHA, and read token required'); return out
    base = '/repos/jussray/'+repo
    try:
        before = api(base+'/branches/main',token)
        if before['commit']['sha'] != sha or before.get('protected') is not True:
            raise ValueError('unexpected main SHA or unprotected branch')
        def read_policy():
            return required_branch_checks(api(base+'/rules/branches/main',token),
                                          api(base+'/branches/main/protection',token))
        authority = read_policy()
        checks, complete = provider_records(base+'/commits/'+sha+'/check-runs',
                                           'check_runs', {'filter':'all'}, token, sha)
        if not complete: raise ValueError('incomplete exact-SHA checks')
        for name, app in sorted(authority):
            match = [c for c in checks if c.get('name') == name
                     and (c.get('app') or {}).get('id') == app]
            if len(match)!=1 or match[0].get('status')!='completed' or match[0].get('conclusion')!='success':
                out['blockers'].append(f'missing, duplicate, or nonpassing required check: {name}')
            else:
                out['required_check_run_ids'].append(match[0]['id'])
        after = api(base+'/branches/main',token)
        if after['commit']['sha']!=sha or after.get('protected') is not True or read_policy()!=authority:
            out['blockers'].append('branch or policy moved during readback')
    except ValueError as e:
        out['blockers'].append(str(e))
    except Exception as e:
        out['blockers'].append('authoritative GitHub evidence inaccessible: '+type(e).__name__)
    out['protected_lane_handoff'] = not out['blockers']
    return out

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--live',action='store_true',help='read GitHub; requires network and GITHUB_TOKEN for authenticated rate limits')
    parser.add_argument('--preflight', metavar='REPO', help='temporary protected-lane precheck; does not authorize release')
    parser.add_argument('--expected-sha', help='full exact main SHA to precheck')
    parser.add_argument('--workers',type=int,default=8,choices=range(1,13))
    parser.add_argument('--out',type=pathlib.Path,default=ROOT/'report.json')
    args=parser.parse_args(); rows=inventory()
    if args.preflight:
        if args.live or not args.expected_sha:
            parser.error('--preflight requires --expected-sha and is distinct from --live')
        report = preflight(args.preflight, args.expected_sha, os.environ.get('GITHUB_TOKEN'))
        print(json.dumps(report, indent=2))
        return 0 if report['protected_lane_handoff'] else 2
    if args.live:
        token=os.environ.get('GITHUB_TOKEN')
        if not token: parser.error('--live requires an authorized read-only GITHUB_TOKEN')
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
            rows=list(pool.map(lambda row:audit(row,token),rows))
    report={'generated_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'mode':'live_read_only' if args.live else 'historical_snapshot',
            'source_scope':'current main SHA and up to 300 workflow runs' if args.live else 'Dec 5 2026 connector sample: five latest main runs, latest observed run SHA only',
            'rows':rows,'plan':plan(rows)}
    args.out.write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({'mode':report['mode'],'queues':{k:len(v) for k,v in report['plan']['queues'].items()},'release_authorized':False,'output':str(args.out)},indent=2))
if __name__=='__main__': sys.exit(main())
