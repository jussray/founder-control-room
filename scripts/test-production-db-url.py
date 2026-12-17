import os
import subprocess
import sys
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("validate-production-db-url.py")

class DatabaseURLTests(unittest.TestCase):
    def check(self, url, valid):
        result = subprocess.run([sys.executable, str(SCRIPT)], env={**os.environ, "SUPABASE_DB_URL": url}, capture_output=True, text=True)
        self.assertEqual(result.returncode == 0, valid)
        self.assertNotIn(url, result.stdout + result.stderr)

    def test_valid(self):
        self.check("postgresql://postgres.example:fake%40password@aws-0-us-east-1.pooler.supabase.com:5432/postgres", True)
        self.check("postgresql://postgres.example:fake%23%5Bkey%5D@aws-0-us-east-1.pooler.supabase.com:5432/postgres", True)

    def test_invalid(self):
        for url in [
            "postgresql://postgres.example:fake@<SESSION_POOLER_HOST>:5432/postgres",
            "postgresql://postgres.example:%5BYOUR-PASSWORD%5D@aws-0-us-east-1.pooler.supabase.com:5432/postgres",
            "postgresql://postgres.example:%3Cpassword%3E@aws-0-us-east-1.pooler.supabase.com:5432/postgres",
            "postgresql://postgres.example:fake@aws-0-us-east-1.pooler.supabase.com:5432/postgres#",
            "\x01postgresql://postgres.example:fake@aws-0-us-east-1.pooler.supabase.com:5432/postgres",
            "postgresql://postgres.example:fake[password]@aws-0-us-east-1.pooler.supabase.com:5432/postgres",
            "postgresql://postgres.example:fake%ZZ@aws-0-us-east-1.pooler.supabase.com:5432/postgres",
            "postgresql://postgres.example:fake@password@aws-0-us-east-1.pooler.supabase.com:5432/postgres",
            "postgresql://postgres.example:fake@aws-0-us-east-1.pooler.supabase.com:6543/postgres",
        ]:
            with self.subTest(case=url):
                self.check(url, False)

if __name__ == "__main__":
    unittest.main()
