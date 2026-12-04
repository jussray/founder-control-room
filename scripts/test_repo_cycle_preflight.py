import unittest
from repo_cycle_preflight import assess

A = 'a' * 40
B = 'b' * 40

class PreflightTests(unittest.TestCase):
    def test_current(self):
        self.assertEqual(assess(A, A, A)['state'], 'CURRENT')
    def test_stale_is_not_retryable(self):
        r = assess(A, A, B)
        self.assertEqual(r['state'], 'STALE_HEAD')
        self.assertEqual(r['next'], 'REACQUIRE_CURRENT_HEAD')
        self.assertFalse(r['retrySameHead'])
    def test_wrong_checkout(self):
        self.assertEqual(assess(A, B, A)['state'], 'CHECKOUT_MISMATCH')
    def test_missing_target(self):
        self.assertEqual(assess(A, A, '')['state'], 'TARGET_UNAVAILABLE')
    def test_invalid_expected(self):
        for value in ('', '0'*40, 'bad', None):
            self.assertEqual(assess(value, A, A)['state'], 'INVALID_EXPECTED_HEAD')
    def test_no_authority(self):
        for args in ((A,A,A),(A,A,B),(A,B,A),(A,A,'')):
            r=assess(*args)
            self.assertFalse(r['grantsExecutionAuthority'])
            self.assertFalse(r['deploymentVerified'])
    def test_invalid_actual_and_target_are_redacted(self):
        r=assess(A, 'SECRET', 'SECRET')
        self.assertIsNone(r['actualHead'])
        self.assertIsNone(r['targetHead'])
