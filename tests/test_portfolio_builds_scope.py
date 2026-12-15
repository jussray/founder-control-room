"""Synthetic test of the read-only Builds secret scope diagnostic."""
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

WORKFLOW = Path(__file__).resolve().parents[1] / '.github/workflows/cloudflare-builds-credential-scope.yml'

class BuildsScopeTests(unittest.TestCase):
    def test_scope_diagnostic(self):
        source = WORKFLOW.read_text()
        self.assertEqual(source.count('TOKEN: ${{ secrets.FCR_CLOUDFLARE_BUILDS_USER_TOKEN }}'), 2)
        self.assertEqual(source.count('environment: production'), 1)
        self.assertEqual(source.count("github.ref == 'refs/heads/main'"), 2)
        self.assertEqual(source.count('gh api'), 4)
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

    def test_credential_use_requires_fresh_main_without_exposing_token_to_lookup(self):
        sections = WORKFLOW.read_text().split('      - name: Observe only sanitized credential shape\n')[1:]
        self.assertEqual(len(sections), 2)
        with tempfile.TemporaryDirectory() as directory:
            gh = Path(directory) / 'gh'
            gh.write_text('''#!/bin/bash
[[ ! -v TOKEN ]] || exit 91
[[ "$GH_TOKEN" == fixture-github ]] || exit 92
[[ "$*" == 'api repos/fixture/example/branches/main --jq .commit.sha' ]] || exit 93
[[ "$FIXTURE_MODE" != unavailable ]] || exit 94
printf '%s\\n' "$FIXTURE_MAIN"
''')
            gh.chmod(0o700)
            expected = 'a' * 40
            for scope, section in enumerate(sections):
                block = re.match(r'(?:          [^\n]*\n)+', section.split('        run: |\n', 1)[1]).group()
                command = '\n'.join(line[10:] for line in block.splitlines())
                for mode, current, allowed in [('fresh', expected, True), ('stale', 'b' * 40, False), ('unavailable', expected, False), ('malformed', 'not-a-sha', False)]:
                    with self.subTest(scope=scope, mode=mode):
                        result = subprocess.run(['bash', '-eu', '-c', command], env={**os.environ, 'PATH': directory + os.pathsep + os.environ['PATH'], 'TOKEN': 'cfut_fixture', 'GH_TOKEN': 'fixture-github', 'GITHUB_REPOSITORY': 'fixture/example', 'GITHUB_SHA': expected, 'FIXTURE_MODE': mode, 'FIXTURE_MAIN': current}, capture_output=True, text=True)
                        self.assertEqual(result.returncode == 0, allowed)
                        self.assertEqual(result.stdout.strip(), 'Credential shape: header-safe-unverified' if allowed else '')
                        self.assertNotIn('cfut_fixture', result.stderr)
