"""Exercise the actual inline deployment preflight without connecting to Supabase."""
import os
from pathlib import Path
import re
import subprocess
import sys
import textwrap
import unittest

WORKFLOW = Path(__file__).resolve().parents[1] / ".github/workflows/deploy.yml"
MATCH = re.search(
    r'^          SUPABASE_DB_URL=[^\n]* python3 - <<\'PY\'\n(.*?)^          PY$',
    WORKFLOW.read_text(),
    flags=re.MULTILINE | re.DOTALL,
)
PREFLIGHT = textwrap.dedent(MATCH.group(1))


class SupabaseDeployUrlTests(unittest.TestCase):
    def run_preflight(self, url):
        return subprocess.run(
            [sys.executable, "-c", PREFLIGHT],
            env={**os.environ, "SUPABASE_DB_URL": url},
            capture_output=True,
            text=True,
            check=False,
        )

    def test_valid_session_url_and_percent_encoded_password(self):
        for host in ("aws-0-us-east-1.pooler.supabase.co", "db.project.supabase.co"):
            with self.subTest(host=host):
                result = self.run_preflight(
                    f"postgresql://postgres.project:synthetic%40%23%25%20example@{host}:5432/postgres"
                )
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("structurally valid", result.stdout)
                self.assertNotIn("synthetic", result.stdout + result.stderr)

    def test_rejects_invalid_urls_without_printing_credentials(self):
        cases = {
            "postgresql://postgres:synthetic@<SESSION_POOLER_HOST>:5432/postgres": "placeholders",
            "postgresql://postgres:synthetic@foo@db.example:5432/postgres": "login encoding",
            "postgresql://postgres:synthetic%XX@db.example:5432/postgres": "login encoding",
            "postgresql://postgres:%5BYOUR-PASSWORD%5D@db.example:5432/postgres": "password placeholder",
            "postgresql://postgres:synthetic@db.example:5432/postgres#fragment": "URL fragment",
            "postgresql://postgres:synthetic@db.example:6543/postgres": "port 5432",
            "postgresql://postgres:synthetic@[broken:5432/postgres": "Malformed connection URL",
        }
        for url, message in cases.items():
            with self.subTest(message=message):
                result = self.run_preflight(url)
                output = result.stdout + result.stderr
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(message, output)
                self.assertNotIn("synthetic", output)
                self.assertNotIn("YOUR-PASSWORD", output)
                self.assertNotIn("Traceback", output)
