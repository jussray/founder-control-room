import unittest
from scripts.repo_reality_receipt import build_receipt

HEAD = 'a' * 40
OTHER = 'b' * 40

class ReceiptTests(unittest.TestCase):
    def receipt(self, observed=HEAD, event='pull_request', missing=(), preflight='success', node_resilience=''):
        return build_receipt(repository='jussray/founder-control-room', event=event, expected=HEAD, observed=observed, run_id='123', attempt='2', missing=missing, preflight=preflight, node_resilience=node_resilience)

    def test_exact_head_verifies_identity_only(self):
        result = self.receipt()
        self.assertEqual(result['checks']['checkout']['status'], 'VERIFIED')
        self.assertEqual(result['checks']['pr_evidence']['status'], 'VERIFIED')
        self.assertEqual(result['checks']['pr_claims']['status'], 'USER-REPORTED')
        self.assertEqual(result['checks']['runtime']['status'], 'UNKNOWN')
        self.assertFalse(result['authorizesMerge'])
        self.assertFalse(result['authorizesDeployment'])

    def test_node_resilience_is_bounded_to_actual_step(self):
        result = self.receipt(node_resilience='success')
        self.assertEqual(result['checks']['node_resilience']['status'], 'VERIFIED')
        self.assertEqual(result['checks']['app_tests']['status'], 'UNKNOWN')
        self.assertEqual(result['checks']['runtime']['status'], 'UNKNOWN')
        self.assertFalse(result['authorizesMerge'])
        self.assertFalse(result['authorizesDeployment'])

    def test_node_resilience_fails_closed(self):
        for outcome, expected in (('failure', 'FAILED'), ('skipped', 'UNKNOWN'),
                                  ('cancelled', 'UNKNOWN'), ('', 'UNKNOWN'),
                                  ('unexpected', 'UNKNOWN')):
            with self.subTest(outcome=outcome):
                self.assertEqual(self.receipt(node_resilience=outcome)['checks']['node_resilience']['status'], expected)
        self.assertEqual(self.receipt(observed=OTHER, node_resilience='success')['checks']['node_resilience']['status'], 'UNKNOWN')
        self.assertEqual(self.receipt(observed=None, node_resilience='success')['checks']['node_resilience']['status'], 'UNKNOWN')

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

if __name__ == '__main__':
    unittest.main()
