#!/usr/bin/env python3
"""Fail closed on missing/mismatched run evidence. No release or deployment authority."""
import argparse
import json
import os
from pathlib import Path
import re
import sys

from portfolio_manifest_io import load_unique

KEYS = ("storyengine", "chiefAi", "sekretBip")
def expect(condition, message):
    if not condition:
        raise ValueError(message)

def validate_contract_details(mode, receipt, manifest, policy):
    """Validate the actual evidence payload, not just its passing envelope."""
    fields = {"sources": "verified", "peers": "peerConstraints", "federation": "federation"}
    field = fields[mode]
    envelope = {"contract", "release", "manifestSha256", "mode", "workflowRunId",
                "validatorCommit", "status", field}
    if mode == "federation":
        envelope.add("runtimeInteroperabilityTested")
        expect(receipt.get("runtimeInteroperabilityTested") is False,
               "federation metadata cannot prove runtime interoperability")
    expect(set(receipt) == envelope, "unexpected or missing contract fields: " + mode)
    rows = receipt.get(field)
    expect(isinstance(rows, list) and len(rows) == len(KEYS), "incomplete contract members: " + mode)
    for key, row in zip(KEYS, rows):
        expect(isinstance(row, dict) and row.get("key") == key, "wrong or duplicate member: " + mode)
        if mode == "sources":
            selected = manifest["repositories"][key]
            expect(set(row) == {"key", "repository", "commit", "approvedHeadSnapshot", "recoveryAncestorsChecked"},
                   "invalid source fields: " + key)
            expect(row.get("repository") == selected["repository"] and row.get("commit") == selected["commit"],
                   "source does not match selected commit: " + key)
            snapshot = row.get("approvedHeadSnapshot")
            expect(isinstance(snapshot, str) and bool(re.fullmatch(r"[0-9a-f]{40}", snapshot)),
                   "invalid approved head snapshot: " + key)
            count = row.get("recoveryAncestorsChecked")
            expect(type(count) is int and count == len(policy.get("requiredRecoveryAncestors", {}).get(key, [])),
                   "incomplete recovery ancestry evidence: " + key)
        elif mode == "peers":
            expect(set(row) == {"key", "declaredPeers", "manifestPresent"}, "invalid peer fields: " + key)
            count, present = row.get("declaredPeers"), row.get("manifestPresent")
            expect(type(count) is int and 0 <= count < len(KEYS) and type(present) is bool,
                   "invalid peer evidence: " + key)
            expect(present or count == 0, "peer manifest absent but peers declared: " + key)
            if policy.get("peerManifestRequired", {}).get(key, False):
                expect(present and count > 0, "missing required peer evidence: " + key)
        else:
            expect(set(row) == {"key", "federationMetadataChecked"} and row.get("federationMetadataChecked") is True,
                   "missing federation boundary evidence: " + key)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--evidence", type=Path, default=Path("evidence"))
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    manifest, digest = load_unique(root / "releases/portfolio-v0.1.0.json")
    policy, _ = load_unique(root / "release-policy/repositories.json")
    run_id = os.environ.get("GITHUB_RUN_ID")
    head = os.environ.get("EXPECTED_COORDINATOR_HEAD_SHA")
    expected_digest = os.environ.get("EXPECTED_MANIFEST_SHA256")
    expect(bool(run_id and run_id.isdigit()), "workflow run ID missing")
    expect(bool(head and re.fullmatch(r"[0-9a-f]{40}", head)), "coordinator head missing")
    expect(expected_digest == digest, "manifest digest mismatch")
    for key in KEYS:
        path = args.evidence / (key + "-suite.json")
        receipt, _ = load_unique(path)
        selected = manifest["repositories"][key]
        expected = {
            "contract": "juss/portfolio-suite-receipt@v1",
            "release": manifest["release"],
            "manifestSha256": digest,
            "coordinatorHead": head,
            "workflowRunId": run_id,
            "repository": selected["repository"],
            "commit": selected["commit"],
            "suite": key,
            "status": "success",
            "passed": True,
            "fullRuntimeCompatibilityProven": False,
        }
        expect(isinstance(receipt, dict) and receipt.get("passed") is True and
               receipt.get("fullRuntimeCompatibilityProven") is False and receipt == expected,
               "invalid or stale test receipt for " + key)
    for mode in ("sources", "peers", "federation"):
        receipt, _ = load_unique(args.evidence / (mode + ".json"))
        expect(isinstance(receipt, dict), "invalid contract receipt: " + mode)
        expect(receipt.get("contract") == "juss/portfolio-candidate-evidence@v1",
            "invalid contract: " + mode)
        expect(receipt.get("mode") == mode and receipt.get("status") == "pass",
            "missing passing contract: " + mode)
        expect(receipt.get("release") == manifest["release"] and
            receipt.get("manifestSha256") == digest,
            "wrong release or digest: " + mode)
        expect(receipt.get("workflowRunId") == run_id, "wrong workflow run: " + mode)
        expect(receipt.get("validatorCommit") == head, "wrong validator head: " + mode)
        validate_contract_details(mode, receipt, manifest, policy)
    print(json.dumps({"manifestSha256": digest, "workflowRunId": run_id,
        "coordinatorHead": head, "exactSuiteReceiptsVerified": list(KEYS),
        "exactContractReceiptsVerified": ["sources", "peers", "federation"],
        "runtimeCompatibilityTested": False,
        "promotionAuthorized": False}, indent=2))

if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError) as exc:
        print("EVIDENCE GATE BLOCKED: " + str(exc), file=sys.stderr)
        sys.exit(1)
