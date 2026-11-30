import unittest
from scripts.pr_evidence_preflight import missing_sections

class EvidenceTests(unittest.TestCase):
    def test_original_failure(self):
        self.assertEqual(missing_sections("Documentation only."), ["Scope", "Verification", "Evidence", "Limits", "Rollback"])

    def test_complete_body(self):
        body = "\n\n".join("### " + label + "\nSubstantive scope-specific explanation." for label in ("Scope", "Verification", "Evidence", "Limits", "Rollback"))
        self.assertEqual(missing_sections(body), [])

    def test_placeholder(self):
        self.assertIn("Verification", missing_sections("### Verification\nPending"))

if __name__ == "__main__":
    unittest.main()
