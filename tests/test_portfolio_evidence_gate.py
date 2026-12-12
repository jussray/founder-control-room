"""Synthetic receipt regressions; no provider or production access."""
import copy
import io
import os
from pathlib import Path
import sys
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import portfolio_evidence_gate as gate


class EvidenceGateTests(unittest.TestCase):
    def setUp(self):
        self.digest = "d" * 64
        self.head = "e" * 40
        self.run_id = "123"
        self.manifest = {"release": "portfolio-v0.1.0", "repositories": {
            key: {"repository": "jussray/" + key, "commit": char * 40}
            for key, char in zip(gate.KEYS, "abc")}}
        self.policy = {"requiredRecoveryAncestors": {"storyengine": ["f" * 40]},
                       "peerManifestRequired": {"storyengine": True, "chiefAi": True}}
        self.files = {"portfolio-v0.1.0.json": self.manifest,
                      "repositories.json": self.policy}
        for key, selected in self.manifest["repositories"].items():
            self.files[key + "-suite.json"] = {
                "contract": "juss/portfolio-suite-receipt@v1", "release": self.manifest["release"],
                "manifestSha256": self.digest, "coordinatorHead": self.head,
                "workflowRunId": self.run_id, **selected, "suite": key,
                "status": "success", "passed": True, "fullRuntimeCompatibilityProven": False}
        for mode, details in {
            "sources": {"verified": [{"key": key, **selected, "approvedHeadSnapshot": "a" * 40,
                "recoveryAncestorsChecked": len(self.policy["requiredRecoveryAncestors"].get(key, []))}
                for key, selected in self.manifest["repositories"].items()]},
            "peers": {"peerConstraints": [{"key": key, "manifestPresent": key != "sekretBip",
                "declaredPeers": 0 if key == "sekretBip" else 1} for key in gate.KEYS]},
            "federation": {"federation": [{"key": key, "federationMetadataChecked": True}
                for key in gate.KEYS], "runtimeInteroperabilityTested": False},
        }.items():
            self.files[mode + ".json"] = {"contract": "juss/portfolio-candidate-evidence@v1",
                "release": self.manifest["release"], "manifestSha256": self.digest, "mode": mode,
                "workflowRunId": self.run_id, "validatorCommit": self.head, "status": "pass", **details}

    def run_gate(self):
        output = io.StringIO()
        with patch.object(gate, "load_unique", side_effect=lambda path: (copy.deepcopy(self.files[Path(path).name]), self.digest)), \
                patch.object(sys, "argv", ["gate", "--evidence", "synthetic"]), \
                patch.dict(os.environ, {"GITHUB_RUN_ID": self.run_id, "EXPECTED_COORDINATOR_HEAD_SHA": self.head,
                    "EXPECTED_MANIFEST_SHA256": self.digest}), redirect_stdout(output):
            gate.main()
        return output.getvalue()

    def test_complete_receipts_do_not_grant_promotion(self):
        self.assertIn('"promotionAuthorized": false', self.run_gate())

    def test_numeric_suite_pass_rejected(self):
        self.files["storyengine-suite.json"]["passed"] = 1
        with self.assertRaises(ValueError): self.run_gate()

    def test_numeric_suite_runtime_claim_rejected(self):
        self.files["chiefAi-suite.json"]["fullRuntimeCompatibilityProven"] = 0
        with self.assertRaises(ValueError): self.run_gate()

    def test_numeric_contract_run_id_rejected(self):
        self.files["sources.json"]["workflowRunId"] = int(self.run_id)
        with self.assertRaises(ValueError): self.run_gate()

    def test_missing_source_details(self):
        del self.files["sources.json"]["verified"]
        with self.assertRaises(ValueError): self.run_gate()

    def test_wrong_selected_sha(self):
        self.files["sources.json"]["verified"][0]["commit"] = "f" * 40
        with self.assertRaises(ValueError): self.run_gate()

    def test_missing_recovery_ancestry_count(self):
        self.files["sources.json"]["verified"][0]["recoveryAncestorsChecked"] = 0
        with self.assertRaises(ValueError): self.run_gate()

    def test_invalid_approved_head(self):
        self.files["sources.json"]["verified"][0]["approvedHeadSnapshot"] = "short"
        with self.assertRaises(ValueError): self.run_gate()

    def test_duplicate_source(self):
        self.files["sources.json"]["verified"][1] = self.files["sources.json"]["verified"][0]
        with self.assertRaises(ValueError): self.run_gate()

    def test_required_peer_missing(self):
        self.files["peers.json"]["peerConstraints"][0].update(manifestPresent=False, declaredPeers=0)
        with self.assertRaises(ValueError): self.run_gate()

    def test_required_peer_empty(self):
        self.files["peers.json"]["peerConstraints"][0]["declaredPeers"] = 0
        with self.assertRaises(ValueError): self.run_gate()

    def test_conflict_with_pass_label(self):
        self.files["peers.json"]["conflicts"] = [{"source": "storyengine"}]
        with self.assertRaises(ValueError): self.run_gate()

    def test_federation_missing_member(self):
        self.files["federation.json"]["federation"].pop()
        with self.assertRaises(ValueError): self.run_gate()

    def test_federation_false_check(self):
        self.files["federation.json"]["federation"][0]["federationMetadataChecked"] = False
        with self.assertRaises(ValueError): self.run_gate()

    def test_unearned_runtime_claim(self):
        self.files["federation.json"]["runtimeInteroperabilityTested"] = True
        with self.assertRaises(ValueError): self.run_gate()


if __name__ == "__main__":
    unittest.main()
