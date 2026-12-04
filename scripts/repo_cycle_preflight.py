"""Classify exact-head preflight evidence without authorizing execution."""
import json
import os
import re
import sys
from pathlib import Path


def valid(value):
    return isinstance(value, str) and bool(re.fullmatch(r'[0-9a-f]{40}', value)) and value != '0' * 40


def assess(expected, actual, target):
    if not valid(expected):
        state, next_action = 'INVALID_EXPECTED_HEAD', 'RESOLVE_APPROVED_HEAD'
    elif not valid(actual) or actual != expected:
        state, next_action = 'CHECKOUT_MISMATCH', 'INSPECT_CHECKOUT'
    elif not valid(target):
        state, next_action = 'TARGET_UNAVAILABLE', 'REACQUIRE_TARGET_EVIDENCE'
    elif target != expected:
        state, next_action = 'STALE_HEAD', 'REACQUIRE_CURRENT_HEAD'
    else:
        state, next_action = 'CURRENT', 'CONTINUE_EXISTING_GATE'
    return dict(schema='fcr/repo-cycle-preflight@1', state=state,
                expectedHead=expected if valid(expected) else None,
                actualHead=actual if valid(actual) else None,
                targetHead=target if valid(target) else None,
                next=next_action, retrySameHead=False,
                grantsExecutionAuthority=False, deploymentVerified=False)


if __name__ == '__main__':
    receipt = assess(os.getenv('EXPECTED_HEAD_SHA'), os.getenv('ACTUAL_HEAD_SHA'), os.getenv('TARGET_TIP_SHA'))
    Path('repo-cycle-preflight.json').write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf-8')
    print('Repo cycle preflight:', receipt['state'], receipt['next'])
    sys.exit(0 if receipt['state'] == 'CURRENT' else 1)
