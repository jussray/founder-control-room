"""Verify Launch72 evidence envelopes; no release authority or provider mutation."""
import argparse
import base64
import json
import math
import re
import time
from pathlib import Path
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from cryptography.hazmat.primitives.serialization import load_pem_public_key


def inspect_receipt(key, receipt, repo, sha, kind, now, max_age=300):
    out = {"contract": "juss/launch72-import@v1", "signatureValid": False,
           "providerEvidenceIndependentlyVerified": False, "promotionAuthorized": False}
    try:
        if not isinstance(key, Ed25519PublicKey) or not re.fullmatch(r"[A-Za-z0-9_.-]+", repo) or repo in (".", "..") or not re.fullmatch(r"[0-9a-f]{40}", sha) or kind not in ("ci", "policy", "runtime"):
            return out
        p = receipt["payload"]
        stamp = p["observed_at"]
        if receipt["schema"] != "launch72-evidence-v1" or type(stamp) not in (int, float) or not math.isfinite(stamp) or not 0 < max_age <= 300 or not 0 <= now - stamp <= max_age:
            return out
        if p["repo"] != repo.lower() or p["sha"] != sha or p["kind"] != kind or p.get("release_authorized") is not False or p.get("result") not in ("pass", "held") or not isinstance(p.get("evidence"), dict):
            return out
        raw = json.dumps(p, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode("utf-8")
        key.verify(base64.b64decode(receipt["signature"], validate=True), b"launch72-evidence-v1\0" + raw)
        return {**out, "signatureValid": True, "repository": repo, "commit": sha,
                "kind": kind, "observedAt": stamp, "reportedResult": p["result"]}
    except (KeyError, ValueError, TypeError, AttributeError, InvalidSignature, OverflowError):
        return out


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--key", type=Path, required=True)
    ap.add_argument("--receipt", type=Path, required=True)
    ap.add_argument("--repo", required=True)
    ap.add_argument("--sha", required=True)
    ap.add_argument("--kind", required=True, choices=("ci", "policy", "runtime"))
    a = ap.parse_args()
    # The caller must provision this trusted public key out of band.
    key = load_pem_public_key(a.key.read_bytes())
    result = inspect_receipt(key, json.loads(a.receipt.read_text()), a.repo, a.sha, a.kind, time.time())
    print(json.dumps(result, sort_keys=True))
    return 0 if result["signatureValid"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
