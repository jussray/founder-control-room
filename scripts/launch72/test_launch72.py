import unittest
from itertools import count
RUN_IDS = count(1)
from launch72 import classify, gate, plan, inventory

SHA='a'*40
OLD='b'*40
def run(name, conclusion, sha=SHA):
    return {'name':name,'conclusion':conclusion,'head_sha':sha,'id':next(RUN_IDS),'status':'completed'}

class LaunchTests(unittest.TestCase):
    def test_old_success_cannot_clear_current_head(self):
        self.assertEqual(classify(SHA,[run('CI','success',OLD)]),'none')
    def test_failure_overrides_success(self):
        self.assertEqual(classify(SHA,[run('CI','success'),run('deploy','failure')]),'fail')
    def test_skipped_is_not_pass(self):
        self.assertEqual(classify(SHA,[run('CI','skipped')]),'skipped')
    def test_pending_overrides_success(self):
        self.assertEqual(classify(SHA,[run('CI','success'),run('deploy',None)]),'pending')
    def test_no_required_configuration_blocks(self):
        self.assertFalse(gate(SHA,[run('CI','success')],[])['ci_candidate'])
    def test_wrong_sha_blocks(self):
        self.assertFalse(gate(SHA,[run('CI','success',OLD)],['CI'])['ci_candidate'])
    def test_all_required_gates(self):
        self.assertTrue(gate(SHA,[run('CI','success'),run('security','success')],['CI','security'])['ci_candidate'])
    def test_missing_required_gate(self):
        self.assertFalse(gate(SHA,[run('CI','success')],['CI','security'])['ci_candidate'])
    def test_conflicting_same_head_evidence_blocks(self):
        self.assertFalse(gate(SHA,[run('CI','success'),run('CI','failure')],['CI'])['ci_candidate'])
    def test_ci_never_authorizes_release(self):
        self.assertFalse(gate(SHA,[run('CI','success')],['CI'])['release_authorized'])
    def test_inventory_unique_and_complete(self):
        self.assertEqual(len(inventory()),61)
        self.assertEqual(len({x['repo'] for x in inventory()}),61)
    def test_plan_retains_all_repos(self):
        p=plan(inventory()); self.assertEqual(sum(len(x) for x in p['queues'].values()),61)
    def test_unknown_is_repair_not_release(self):
        p=plan([{'repo':'unknown','status':'unknown'}]);self.assertEqual(p['queues']['repair_or_reconcile'],['unknown'])

if __name__=='__main__': unittest.main()
