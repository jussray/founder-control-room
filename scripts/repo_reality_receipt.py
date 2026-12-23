"""Scoped evidence receipt; never a merge or deployment authorization."""
import json
import os
import re
import subprocess
from pathlib import Path


def build_receipt(*, repository, event, expected, observed, run_id, attempt, missing, preflight):
    if not (re.fullmatch(r'[\w.-]+/[\w.-]+', repository) and re.fullmatch(r'[0-9a-f]{40}', expected) and re.fullmatch(r'[1-9][0-9]*', run_id) and re.fullmatch(r'[1-9][0-9]*', attempt)):
        raise ValueError('invalid evidence identity')
    exact = observed == expected
    checkout = 'VERIFIED' if exact else ('FAILED' if observed else 'UNKNOWN')
    is_pr = event == 'pull_request'
    allowed = ('Scope', 'Verification', 'Evidence', 'Limits', 'Rollback')
    missing = [name for name in allowed if name in missing]
    format_status = ('NOT_APPLICABLE' if not is_pr else 'UNKNOWN' if not exact else 'FAILED' if missing or preflight == 'failure' else 'VERIFIED' if preflight == 'success' else 'UNKNOWN')
    return {
        'contract': 'juss/repo-reality-receipt@v1',
        'repository': repository, 'event': event, 'expectedHead': expected,
        'observedHead': observed, 'runId': int(run_id), 'runAttempt': int(attempt),
        'checks': {
            'checkout': {'status': checkout, 'classification': 'OBSERVED', 'source': 'git rev-parse HEAD', 'criterion': 'observed HEAD equals event-bound expected SHA'},
            'pr_evidence': {'status': format_status, 'classification': 'OBSERVED', 'source': 'PR event body and evidence preflight step outcome', 'criterion': 'five visible non-placeholder sections and successful validator', 'missingSections': missing},
            'pr_claims': {'status': 'USER-REPORTED' if is_pr else 'NOT_APPLICABLE', 'source': 'PR description; not independently established'},
            'app_tests': {'status': 'UNKNOWN', 'criterion': 'separate exact-head test observations required'},
            'runtime': {'status': 'UNKNOWN', 'criterion': 'separate production readback required'},
            'required_rules': {'status': 'UNKNOWN', 'criterion': 'separate live provider policy observation required'},
        },
        'receiptClassification': 'AUTHORED',
        'authorizesMerge': False, 'authorizesDeployment': False,
    }


def current_pr_body(repository, pr_number, runner=subprocess.run):
    if not re.fullmatch(r'[\w.-]+/[\w.-]+', repository) or not isinstance(pr_number, int) or isinstance(pr_number, bool) or pr_number < 1:
        raise ValueError('invalid PR identity')
    result = runner(
        ['gh', 'api', f'repos/{repository}/pulls/{pr_number}', '--jq', '.body'],
        capture_output=True, text=True, check=False,
    )
    if result.returncode != 0:
        raise RuntimeError('current PR body read failed')
    return result.stdout


def resolve_pr_number(env_value, event_payload):
    candidate = env_value
    if candidate in (None, ''):
        candidate = (event_payload.get('pull_request') or {}).get('number')
    if isinstance(candidate, bool):
        raise ValueError('invalid pull request number')
    try:
        number = int(candidate)
    except (TypeError, ValueError):
        raise ValueError('invalid pull request number')
    if number < 1:
        raise ValueError('invalid pull request number')
    return number


def main():
    from scripts.pr_evidence_preflight import missing_sections
    env = os.environ
    event = env['GITHUB_EVENT_NAME']
    observed = subprocess.run(['git', 'rev-parse', 'HEAD'], capture_output=True, text=True, check=False)
    head = observed.stdout.strip() if observed.returncode == 0 else None
    preflight = env.get('EVIDENCE_PREFLIGHT_OUTCOME', '')
    if event == 'pull_request':
        payload = json.loads(Path(env['GITHUB_EVENT_PATH']).read_text(encoding='utf-8'))
        pr_number = resolve_pr_number(env.get('PR_NUMBER'), payload)
        body = current_pr_body(env['GITHUB_REPOSITORY'], pr_number)
        missing = missing_sections(body)
    else:
        missing = []
    receipt = build_receipt(repository=env['GITHUB_REPOSITORY'], event=event, expected=env['EXPECTED_HEAD_SHA'], observed=head, run_id=env['GITHUB_RUN_ID'], attempt=env['GITHUB_RUN_ATTEMPT'], missing=missing, preflight=preflight)
    path = Path('artifacts/repo-reality-receipt.json')
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf-8')
    if receipt['checks']['checkout']['status'] != 'VERIFIED' or (event == 'pull_request' and receipt['checks']['pr_evidence']['status'] != 'VERIFIED'):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
