import unittest
from types import SimpleNamespace
from scripts.repo_reality_receipt import build_receipt, current_pr_body, resolve_pr_number

HEAD = 'a' * 40
OTHER = 'b' * 40

class ReceiptTests(unittest.TestCase):
    def receipt(self, observed=HEAD, event='pull_request', missing=(), preflight='success'):
        return build_receipt(repository='jussray/founder-control-room', event=event, expected=HEAD, observed=observed, run_id='123', attempt='2', missing=missing, preflight=preflight)

    def test_exact_head_verifies_identity_only(self):
        result = self.receipt()
        self.assertEqual(result['checks']['checkout']['status'], 'VERIFIED')
        self.assertEqual(result['checks']['pr_evidence']['status'], 'VERIFIED')
        self.assertEqual(result['checks']['pr_claims']['status'], 'USER-REPORTED')
        self.assertEqual(result['checks']['runtime']['status'], 'UNKNOWN')
        self.assertFalse(result['authorizesMerge'])
        self.assertFalse(result['authorizesDeployment'])

    def test_wrong_head_cannot_verify_evidence(self):
        result = self.receipt(observed=OTHER)
        self.assertEqual(result['checks']['checkout']['status'], 'FAILED')
        self.assertEqual(result['checks']['pr_evidence']['status'], 'UNKNOWN')

    def test_missing_sections_fail(self):
        self.assertEqual(self.receipt(missing=('Limits',), preflight='failure')['checks']['pr_evidence']['status'], 'FAILED')

    def test_skipped_or_failed_validator_is_not_green(self):
        for status in ('skipped', 'cancelled', 'failure', ''):
            self.assertNotEqual(self.receipt(preflight=status)['checks']['pr_evidence']['status'], 'VERIFIED')

    def test_push_does_not_claim_pr_checks(self):
        self.assertEqual(self.receipt(event='push')['checks']['pr_evidence']['status'], 'NOT_APPLICABLE')

    def test_invalid_identity_fails_closed(self):
        with self.assertRaises(ValueError):
            build_receipt(repository='x', event='push', expected='abc', observed='abc', run_id='123', attempt='1', missing=(), preflight='success')

    def test_pr_number_falls_back_to_event_payload(self):
        self.assertEqual(resolve_pr_number(None, {'pull_request': {'number': 1389}}), 1389)

    def test_pr_number_environment_value_takes_precedence(self):
        self.assertEqual(resolve_pr_number('1390', {'pull_request': {'number': 1389}}), 1390)

    def test_pr_number_rejects_invalid_payload(self):
        for value in (None, 0, -1, True, 'not-a-number'):
            with self.assertRaises(ValueError):
                resolve_pr_number(None, {'pull_request': {'number': value}})

    def test_current_pr_body_uses_live_provider_readback(self):
        calls = []
        body = '### Scope\\nCurrent body from GitHub\\n'
        def runner(command, **kwargs):
            calls.append((command, kwargs))
            return SimpleNamespace(returncode=0, stdout=body, stderr='')
        self.assertEqual(current_pr_body('jussray/founder-control-room', 1389, runner=runner), body)
        self.assertEqual(calls[0][0], ['gh', 'api', 'repos/jussray/founder-control-room/pulls/1389', '--jq', '.body'])
        self.assertTrue(calls[0][1]['capture_output'])
        self.assertTrue(calls[0][1]['text'])
        self.assertFalse(calls[0][1]['check'])

    def test_current_pr_body_fails_closed_when_provider_readback_fails(self):
        def runner(command, **kwargs):
            return SimpleNamespace(returncode=1, stdout='', stderr='sensitive provider detail')
        with self.assertRaisesRegex(RuntimeError, 'current PR body read failed'):
            current_pr_body('jussray/founder-control-room', 1389, runner=runner)

    def test_current_pr_body_rejects_invalid_identity(self):
        with self.assertRaises(ValueError):
            current_pr_body('jussray/founder-control-room', 0, runner=lambda *args, **kwargs: None)

if __name__ == '__main__':
    unittest.main()
