import unittest
from pathlib import Path
from scripts.pr_evidence_preflight import missing_sections

class EvidenceTests(unittest.TestCase):
    def test_original_failure(self):
        self.assertEqual(missing_sections("Documentation only."), ["Scope", "Verification", "Evidence", "Limits", "Rollback"])

    def test_complete_body(self):
        body = "\n\n".join("### " + label + "\nSubstantive scope-specific explanation." for label in ("Scope", "Verification", "Evidence", "Limits", "Rollback"))
        self.assertEqual(missing_sections(body), [])

    def test_placeholder(self):
        self.assertIn("Verification", missing_sections("### Verification\nPending"))

    def test_commented_headings_are_not_evidence(self):
        body = "\n\n".join("### " + label + "\nSubstantive scope-specific explanation." for label in ("Scope", "Verification", "Evidence", "Limits", "Rollback"))
        self.assertEqual(missing_sections("<!--\n" + body + "\n-->"), ["Scope", "Verification", "Evidence", "Limits", "Rollback"])

    def test_hidden_text_cannot_satisfy_visible_section(self):
        self.assertIn("Verification", missing_sections("### Verification\n<!-- substantive but hidden verification text -->"))

    def test_hidden_heading_does_not_shadow_visible_evidence(self):
        body = "<!--\n### Verification\nPending\n-->\n### Verification\nObserved exact-head test output."
        self.assertNotIn("Verification", missing_sections(body))

    def test_workflow_reads_current_provider_pr_body_not_stale_event_snapshot(self):
        workflow = Path(".github/workflows/repo-reality.yml").read_text(encoding="utf-8")
        self.assertIn("pull-requests: read", workflow)
        self.assertIn('gh api "repos/${GITHUB_REPOSITORY}/pulls/${PR_NUMBER}" --jq .body', workflow)
        self.assertNotIn('payload = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())', workflow)

if __name__ == "__main__":
    unittest.main()
