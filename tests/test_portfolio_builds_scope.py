"""Synthetic test of the read-only Builds secret scope diagnostic."""
import os
import re
import subprocess
import unittest
from pathlib import Path

WORKFLOW = Path(__file__).resolve().parents[1] / '.github/workflows/cloudflare-builds-credential-scope.yml'

class BuildsScopeTests(unittest.TestCase):
    def test_scope_diagnostic(self):
        source = WORKFLOW.read_text()
        self.assertEqual(source.count('TOKEN: ${{ secrets.FCR_CLOUDFLARE_BUILDS_USER_TOKEN }}'), 2)
        self.assertEqual(source.count('environment: production'), 1)
        self.assertEqual(source.count("github.ref == 'refs/heads/main'"), 2)
        self.assertEqual(source.count('gh api'), 2)
        self.assertNotIn('secrets.CLOUDFLARE_API_TOKEN', source)
        blocks = re.findall(r'          export LC_ALL=C\n(?:          [^\n]*\n)+', source)
        self.assertEqual(len(blocks), 2)
        self.assertEqual(blocks[0], blocks[1])
        command = '\n'.join(line[10:] for line in blocks[0].splitlines())
        for token, expected in [('', 'missing'), ('fixture\u2019', 'non-printable-or-non-ascii'), ('fixture token', 'whitespace'), ('cfat_fixture', 'unsupported-account-token'), ('cfk_fixture', 'unsupported-global-key'), ('"fixture"', 'wrapped-or-assignment'), ('TOKEN=fixture', 'wrapped-or-assignment'), ('cfut_fixture', 'header-safe-unverified')]:
            with self.subTest(expected=expected):
                result = subprocess.run(['bash', '-eu', '-c', command], env={**os.environ, 'TOKEN': token}, capture_output=True, text=True, check=True)
                self.assertEqual(result.stdout.strip(), 'Credential shape: ' + expected)
                self.assertEqual(result.stderr, '')
