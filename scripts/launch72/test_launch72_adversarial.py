"""Independent contract probes for Launch72; run with the extracted package on PYTHONPATH.
Expected to expose failures in the original release candidate. No network or writes to GitHub.
"""
import unittest
from unittest.mock import patch
import launch72 as m

SHA = 'a' * 40
OLD = 'b' * 40

def run(name='CI', conclusion='success', sha=SHA, **kw):
    return dict(dict(name=name, conclusion=conclusion, head_sha=sha, id=1,
                     status='completed'), **kw)

class AdversarialTests(unittest.TestCase):
    def test_unknown_conclusion_must_not_clear_candidate(self):
        self.assertFalse(m.gate(SHA,[run(),run('Other','unexpected')],['CI'])['ci_candidate'])
    def test_queued_run_must_not_clear_candidate(self):
        self.assertFalse(m.gate(SHA,[run(status='queued')],['CI'])['ci_candidate'])
    def test_duplicate_records_cannot_prove_completeness(self):
        with patch.object(m,'api',side_effect=[{'sha':SHA},{'workflow_runs':[run(),run()], 'total_count':2},{'sha':SHA}]):
            self.assertFalse(m.audit({'repo':'test','proposed_required_workflows':['CI']},'dummy')['complete'])
    def test_mixed_sha_records_cannot_prove_completeness(self):
        with patch.object(m,'api',side_effect=[{'sha':SHA},{'workflow_runs':[run(sha=OLD),run(id=2)], 'total_count':2},{'sha':SHA}]):
            self.assertFalse(m.audit({'repo':'test','proposed_required_workflows':['CI']},'dummy')['complete'])
    def test_unverified_candidate_not_runtime_ready(self):
        row={'repo':'test','status':'pass','ci_candidate':False}
        self.assertNotIn('test',m.plan([row])['queues']['runtime_verification'])
    def test_duplicate_inventory_rows_rejected_or_deduplicated(self):
        row={'repo':'test','status':'pass'}
        try:
            p=m.plan([row,row])
        except ValueError:
            return
        self.assertEqual(sum(len(v) for v in p['queues'].values()),1)
    def test_moving_head_blocks_candidate(self):
        with patch.object(m,'api',side_effect=[{'sha':SHA},{'workflow_runs':[run()], 'total_count':1},{'sha':OLD}]):
            self.assertFalse(m.audit({'repo':'test','proposed_required_workflows':['CI']},'dummy')['ci_candidate'])
    def test_truncated_response_blocks_candidate(self):
        with patch.object(m,'api',side_effect=[{'sha':SHA},{'workflow_runs':[run()], 'total_count':2},{'sha':SHA}]):
            self.assertFalse(m.audit({'repo':'test','proposed_required_workflows':['CI']},'dummy')['ci_candidate'])
    def test_release_always_blocked(self):
        self.assertFalse(m.gate(SHA,[run()],['CI'])['release_authorized'])

if __name__=='__main__': unittest.main(verbosity=2)
