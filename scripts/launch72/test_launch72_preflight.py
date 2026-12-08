import datetime
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

from launch72 import EXPIRY, preflight

SHA = 'a' * 40
MAIN = {'protected': True, 'commit': {'sha': SHA}}
RULES = [{'type': 'required_status_checks', 'parameters': {
    'required_status_checks': [{'context': 'Verify release', 'integration_id': 12}]}}]
CHECK = {'head_sha': SHA, 'id': 31, 'name': 'Verify release',
         'status': 'completed', 'conclusion': 'success', 'app': {'id': 12}}
NOW = EXPIRY - datetime.timedelta(hours=1)
REPO = 'founder-control-room'

def run(*, rules=RULES, after=MAIN, checks=None, readback=True):
    checks = [CHECK] if checks is None else checks
    api_results = [MAIN, rules, {}, {'total_count': len(checks), 'check_runs': checks},
                   after, rules if readback else [], {}]
    with patch('launch72.api', side_effect=api_results) as api:
        result = preflight(REPO, SHA, 'mock', NOW)
        return result, api

class PreflightTests(unittest.TestCase):
    def test_exact_checks_can_handoff_but_not_authorize_deploy(self):
        result, api = run()
        self.assertTrue(result['protected_lane_handoff'])
        self.assertFalse(result['release_authorized'])
        self.assertEqual(result['required_check_run_ids'], [31])
        self.assertEqual(api.call_count, 7)
    def test_wrong_git_app_cannot_satisfy_check(self):
        self.assertFalse(run(checks=[dict(CHECK,app={'id':13})])[0]['protected_lane_handoff'])
    def test_unknown_conclusion_blocks(self):
        self.assertFalse(run(checks=[dict(CHECK,conclusion='unexpected')])[0]['protected_lane_handoff'])
    def test_pending_success_conclusion_blocks(self):
        self.assertFalse(run(checks=[dict(CHECK,status='queued')])[0]['protected_lane_handoff'])
    def test_skipped_check_blocks(self):
        self.assertFalse(run(checks=[dict(CHECK,conclusion='skipped')])[0]['protected_lane_handoff'])
    def test_multiple_exact_successes_are_ambiguous(self):
        self.assertFalse(run(checks=[CHECK,dict(CHECK,id=32)])[0]['protected_lane_handoff'])
    def test_out_of_scope_sha_blocks(self):
        self.assertFalse(run(checks=[dict(CHECK,head_sha='b'*40)])[0]['protected_lane_handoff'])
    def test_drifted_branch_blocks(self):
        self.assertFalse(run(after={'protected':True,'commit':{'sha':'b'*40}})[0]['protected_lane_handoff'])
    def test_changed_policy_blocks(self):
        self.assertFalse(run(readback=False)[0]['protected_lane_handoff'])
    def test_no_authoritative_policy_blocks(self):
        self.assertFalse(run(rules=[])[0]['protected_lane_handoff'])
    def test_preflight_expiry_has_no_network_access(self):
        with patch('launch72.api') as api:
            self.assertFalse(preflight(REPO,SHA,'mock',EXPIRY)['protected_lane_handoff'])
            api.assert_not_called()
    def test_cli_blocks_without_read_token(self):
        env={k:v for k,v in os.environ.items() if k!='GITHUB_TOKEN'}
        result = subprocess.run([sys.executable,'launch72.py','--preflight',REPO,
                                 '--expected-sha',SHA],cwd=Path(__file__).resolve().parent,
                                env=env,text=True,capture_output=True)
        self.assertEqual(result.returncode,2, result.stderr)
        self.assertFalse(json.loads(result.stdout)['release_authorized'])
