"""Guard insertion order and least-authority boundaries in native workflows."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]


class FcrIntegrationTests(unittest.TestCase):
    def test_ref_pin_and_native_approval_precede_preflight_provider_use_follows(self):
        for name in ("deploy.yml", "worker-reconcile.yml"):
            with self.subTest(workflow=name):
                workflow = (ROOT / ".github/workflows" / name).read_text()
                gate = workflow.split("\n  authority-gate:\n", 1)[1]
                native = gate.index("Verify production authority and current main")
                launch = gate.index("Run optional Launch72 exact-head preflight")
                provider = gate.index("Verify Cloudflare accepts the deploy credential")
                self.assertLess(native, launch)
                self.assertLess(launch, provider)
                self.assertIn("environment: production", gate[:native])
                self.assertIn('test "$GITHUB_REF" = "refs/heads/main"', gate[launch:provider])
                self.assertIn('--expected-sha "$EXPECTED_HEAD_SHA"', gate[launch:provider])
                self.assertIn("LAUNCH72_POLICY_READ_TOKEN", gate[launch:provider])
                self.assertEqual(workflow.count("LAUNCH72_POLICY_READ_TOKEN"), 1)
                self.assertNotIn("continue-on-error", gate[launch:provider])
                self.assertEqual(workflow.count("--preflight founder-control-room"), 1)

    def test_regressions_are_in_the_existing_python_ci_job(self):
        workflow = (ROOT / ".github/workflows/ci.yml").read_text()
        self.assertEqual(workflow.count("unittest discover -s scripts/launch72"), 1)

    def test_gate_is_not_a_second_approval_or_production_writer(self):
        script = (ROOT / "scripts/launch72/launch72.py").read_text()
        self.assertIn("'release_authorized':False", script)
        self.assertNotIn("method='POST'", script)
        self.assertNotIn('method="POST"', script)


if __name__ == "__main__":
    unittest.main()
