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

    def test_commented_headings_are_not_evidence(self):
        body = "\n\n".join("### " + label + "\nSubstantive scope-specific explanation." for label in ("Scope", "Verification", "Evidence", "Limits", "Rollback"))
        self.assertEqual(missing_sections("<!--\n" + body + "\n-->"), ["Scope", "Verification", "Evidence", "Limits", "Rollback"])

    def test_hidden_text_cannot_satisfy_visible_section(self):
        self.assertIn("Verification", missing_sections("### Verification\n<!-- substantive but hidden verification text -->"))

    def test_hidden_heading_does_not_shadow_visible_evidence(self):
        body = "<!--\n### Verification\nPending\n-->\n### Verification\nObserved exact-head test output."
        self.assertNotIn("Verification", missing_sections(body))


    def test_second_level_headings_are_valid_visible_evidence(self):
        labels = ("Scope", "Verification", "Evidence", "Limits", "Rollback")
        body = "\n\n".join("## " + name + "\nConcrete observed outcome and bounded uncertainty." for name in labels)
        self.assertEqual(missing_sections(body), [])

    def test_mixed_h2_h3_format_is_valid_but_hidden_headers_do_not_count(self):
        body = "## Scope\nChanges only the verifier format.\n\n### Verification\nOffline test executed successfully.\n\n## Evidence\nObserved the exact failed job and status.\n\n### Limits\nNo production proof or merge authority.\n\n## Rollback\nRevert via protected review if required."
        self.assertEqual(missing_sections(body), [])
        hidden = "<!--\n## Verification\nA hidden comment must not count.\n-->\n### Verification\nTBD"
        self.assertIn("Verification", missing_sections(hidden))

    def test_other_heading_levels_are_not_evidence(self):
        labels = ("Scope", "Verification", "Evidence", "Limits", "Rollback")
        for level in ("#", "####"):
            body = "\n\n".join(level + " " + name + "\nVisible but not a supported section heading." for name in labels)
            self.assertEqual(missing_sections(body), list(labels))

if __name__ == "__main__":
    unittest.main()
