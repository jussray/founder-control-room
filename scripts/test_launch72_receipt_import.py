import base64
import json
import unittest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from launch72_receipt_import import inspect_receipt


class ReceiptTests(unittest.TestCase):
    def test_signature_scope_freshness_and_no_authority(self):
        key = Ed25519PrivateKey.generate()
        sha = "a" * 40
        payload = {"repo": "jusspay", "sha": sha, "kind": "ci", "observed_at": 100,
                   "release_authorized": False, "result": "pass", "evidence": {}}
        def sign(p):
            raw = json.dumps(p, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode("utf-8")
            return {"schema": "launch72-evidence-v1", "payload": p,
                    "signature": base64.b64encode(key.sign(b"launch72-evidence-v1\0" + raw)).decode()}
        receipt = sign(payload)
        def check(r=receipt, repo="JussPay", head=sha, now=101, pub=key.public_key()):
            return inspect_receipt(pub, r, repo, head, "ci", now)
        good = check()
        self.assertTrue(good["signatureValid"])
        self.assertFalse(good["promotionAuthorized"])
        self.assertFalse(good["providerEvidenceIndependentlyVerified"])
        self.assertFalse(check(head="b" * 40)["signatureValid"])
        self.assertFalse(check(repo="Other")["signatureValid"])
        self.assertFalse(check(now=401)["signatureValid"])
        self.assertFalse(check(now=99)["signatureValid"])
        self.assertFalse(check(pub=Ed25519PrivateKey.generate().public_key())["signatureValid"])
        self.assertFalse(check(sign(dict(payload, release_authorized=True)))["signatureValid"])
        self.assertFalse(check(dict(receipt, payload=dict(payload, result="held")))["signatureValid"])


if __name__ == "__main__":
    unittest.main()
