#!/usr/bin/env python3
"""Weekly GATE-PRECONDITION WITNESS — read-only recurrence guard (Ray, 2026-12-02).

Witnesses, from OUTSIDE CI, the preconditions whose drift otherwise only
surfaces as red CI runs with auth-gated logs:

  1. THINK-TANK Cloudflare Access boundary — the repo's own contract
     (scripts/access-boundary-contract.mjs) re-implemented condition-by-condition
     against live Cloudflare state read through the stored connector helper.
  2. StoryEngine coherence — source-bound productionOrigin (public repo) vs the
     live /healthz + /runtime-identity witnesses vs current main head, plus the
     Production Proof verdict pattern from public workflow runs. The GitHub
     environment variable itself is NOT readable from this seat and is never
     claimed; only observable coherence is reported.
  3. Sekret-Bip Pages branch authority — the 8 locally checkable conditions of
     the repo's audit script against the live Pages project. The Workers Builds
     half needs a user-scoped token and is reported NOT_WITNESSABLE by name on
     every run; silence about that half is not an option.
  4. promptos Runtime Provider Proof — last run state from the public API.
     Its config values are founder-side and NOT witnessable; named plainly.

READ-ONLY. Never rotates, sets, weakens, or dispatches anything.
Output: state.json next to this script + a printed summary. The script diffs
itself against the previous state.json and reports condition-level changes.
"""
import json
import subprocess
import sys
import urllib.request
import urllib.error
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
STATE_PATH = HERE / "state.json"
CF_API = Path.home() / "workspace/custom-connectors/custom.legacy-cloudflare/bin/cf_api.py"
ACCOUNT_ID = "9b59861bd1747cf7525571b4c51d2aa0"  # Mcgill.raylene@gmail.com's Account (verified via /accounts)
GH = "https://api.github.com"
UA = {"User-Agent": "gate-precondition-witness", "Accept": "application/vnd.github+json"}


def http_json(url, timeout=25):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", "replace"))


def http_json_retry(url, attempts=3):
    """Edge/front-door probes can drop a connection; retry before believing a failure."""
    import time
    last = None
    for i in range(attempts):
        try:
            return http_json(url)
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2 * (i + 1))
    raise last


def cf_get(path):
    out = subprocess.run(
        [sys.executable, str(CF_API), "GET", path],
        capture_output=True, text=True, timeout=60,
    )
    payload = json.loads(out.stdout)
    if not payload.get("success"):
        raise RuntimeError(f"Cloudflare GET {path} failed: {payload.get('errors')}")
    return payload.get("result")


# ---------------------------------------------------------------- THINK-TANK
def unique_named(items, name):
    found = [x for x in items if x.get("name") == name]
    return found[0] if len(found) == 1 else None


def owner_emails(include):
    """Mirror ownerEmails() in access-boundary-contract.mjs. Returns sorted list or None."""
    if not isinstance(include, list) or not (1 <= len(include) <= 5):
        return None
    values = []
    for entry in include:
        if not isinstance(entry, dict) or len(entry) != 1:
            return None
        email = (entry.get("email") or {}).get("email")
        if not isinstance(email, str) or "@" not in email or "." not in email.split("@")[-1]:
            return None
        values.append(email.lower())
    values.sort()
    if len(set(values)) != len(values):
        return None
    return values


def checked_worker_id(app):
    dests = (app or {}).get("destinations") or []
    if (app or {}).get("type") != "self_hosted" or len(dests) != 1:
        return None
    d = dests[0]
    if d.get("type") != "worker" or not d.get("worker_id"):
        return None
    return d["worker_id"]


def witness_thinktank():
    cond = {}
    try:
        apps = cf_get(f"/accounts/{ACCOUNT_ID}/access/apps?per_page=100&page=1")
        policies = cf_get(f"/accounts/{ACCOUNT_ID}/access/policies?per_page=100&page=1")
        front = cf_get(f"/accounts/{ACCOUNT_ID}/workers/scripts/think-tank-public-front-door/settings")
    except Exception as e:  # credential/API failure is itself the witness result
        return {"status": "UNKNOWN", "error": str(e)[:300],
                "conditions": {"live_read": "FAIL"}}
    pub = unique_named(apps, "think-tank-public-front-door - Public Only")
    org = unique_named(apps, "think-tank - Cloudflare Workers")
    own = unique_named(policies, "Allow founder owner mailboxes")
    cond["public_app_present"] = "PASS" if pub else "FAIL"
    cond["origin_app_present"] = "PASS" if org else "FAIL"
    cond["owner_policy_present"] = "PASS" if own else "FAIL"
    pub_w = checked_worker_id(pub)
    org_w = checked_worker_id(org)
    cond["public_app_single_worker_destination"] = "PASS" if pub_w else "FAIL"
    cond["origin_app_single_worker_destination"] = "PASS" if org_w else "FAIL"
    cond["distinct_worker_destinations"] = "PASS" if (pub_w and org_w and pub_w != org_w) else "FAIL"
    # public bypass policy
    ok = False
    if pub and len(pub.get("policies") or []) == 1:
        p = pub["policies"][0]
        inc = p.get("include") or []
        ok = (p.get("name") == "Public homepage Worker bypass" and p.get("decision") == "bypass"
              and p.get("reusable") is not True and len(inc) == 1 and "everyone" in inc[0]
              and len(inc[0]) == 1 and not p.get("exclude") and not p.get("require"))
    cond["public_everyone_bypass"] = "PASS" if ok else "FAIL"
    # origin owner-only policy
    ok = False
    if org and len(org.get("policies") or []) == 1:
        p = org["policies"][0]
        ok = (p.get("name") == "Think Tank origin - owner mailboxes" and p.get("decision") == "allow"
              and p.get("reusable") is False and not p.get("exclude") and not p.get("require"))
    cond["origin_owner_only_policy"] = "PASS" if ok else "FAIL"
    cond["owner_policy_decision_allow"] = "PASS" if (own and own.get("decision") == "allow") else "FAIL"
    expected = owner_emails((own or {}).get("include"))
    actual = owner_emails(((org or {}).get("policies") or [{}])[0].get("include")) if org and org.get("policies") else None
    cond["owner_email_set_matches"] = "PASS" if (expected is not None and expected == actual) else "FAIL"
    bindings = [b for b in (front or {}).get("bindings", [])
                if b.get("type") == "service" and b.get("name") == "APP"
                and b.get("service") == "think-tank" and b.get("environment") == "production"]
    cond["front_door_APP_service_binding"] = "PASS" if len(bindings) == 1 else "FAIL"
    status = "PASS" if all(v == "PASS" for v in cond.values()) else "FAIL"
    return {"status": status, "conditions": cond,
            "owner_identity_count": len(actual) if actual else None}


# --------------------------------------------------------------- STORYENGINE
SE_PROOF_WORKFLOW = 352094238  # StoryEngine Production Proof


def witness_storyengine():
    out = {"env_var_note": "STORYENGINE_PRODUCTION_ORIGIN value is founder-side and NOT readable "
                           "from this seat; this section reports observable coherence only."}
    try:
        cfg = http_json("https://raw.githubusercontent.com/jussray/StoryEngine/main/"
                        "story-engine/config/domain-authority.json")
        out["production_origin"] = cfg.get("productionOrigin")
        out["runtime_origin"] = cfg.get("runtimeOrigin")
    except Exception as e:
        out.update(status="UNKNOWN", error=f"domain-authority read failed: {str(e)[:200]}")
        return out
    try:
        main_sha = http_json(f"{GH}/repos/jussray/StoryEngine/commits/main")["sha"]
    except Exception:
        main_sha = None
    out["repo_main_head"] = main_sha
    try:
        health = http_json_retry(out["production_origin"].rstrip("/") + "/healthz")
        out["healthz"] = {"status": health.get("status"), "release_sha": health.get("release_sha")}
    except Exception as e:
        out["healthz"] = {"error": str(e)[:200]}
    for label, origin in (("runtime_identity_runtime_origin", out.get("runtime_origin")),
                          ("runtime_identity_production_origin", out.get("production_origin"))):
        try:
            ident = http_json_retry(origin.rstrip("/") + "/runtime-identity")
            out[label] = {"release_sha": ident.get("release_sha"),
                          "runtime_mode": ident.get("runtime_mode"),
                          "release_sha_source": ident.get("release_sha_source")}
        except Exception as e:
            out[label] = {"error": str(e)[:200]}
    live_sha = ((out.get("healthz") or {}).get("release_sha")
                or (out.get("runtime_identity_runtime_origin") or {}).get("release_sha")
                or (out.get("runtime_identity_production_origin") or {}).get("release_sha"))
    out["live_release_matches_main_head"] = (
        bool(live_sha and main_sha and live_sha == main_sha) if (live_sha and main_sha) else None)
    # Production Proof verdict pattern (public runs; verdict job name carries the verdict)
    verdicts = []
    try:
        runs = http_json(f"{GH}/repos/jussray/StoryEngine/actions/workflows/"
                         f"{SE_PROOF_WORKFLOW}/runs?per_page=6").get("workflow_runs", [])
        for r in runs:
            entry = {"run_id": r["id"], "head_sha": r["head_sha"],
                     "conclusion": r.get("conclusion"), "verdict": None}
            try:
                jobs = http_json(f"{GH}/repos/jussray/StoryEngine/actions/runs/{r['id']}/jobs").get("jobs", [])
                for j in jobs:
                    if "verdict" in (j.get("name") or "").lower():
                        entry["verdict_job"] = j["name"]
                        if "NOT VERIFIED" in j["name"]:
                            entry["verdict"] = "NOT VERIFIED"
                        elif "FAILED" in j["name"]:
                            entry["verdict"] = "FAILED"
                        elif "VERIFIED" in j["name"]:
                            entry["verdict"] = "VERIFIED"
            except Exception:
                pass
            verdicts.append(entry)
    except Exception as e:
        out["production_proof_runs_error"] = str(e)[:200]
    out["production_proof_recent"] = verdicts
    out["production_proof_any_verified_recent"] = any(v.get("verdict") == "VERIFIED" for v in verdicts)
    healthy = ((out.get("healthz") or {}).get("status") == "ok"
               or (out.get("runtime_identity_runtime_origin") or {}).get("runtime_mode") == "production")
    out["production_healthy"] = healthy
    out["status"] = ("HEALTHY_BUT_GATE_UNPROVEN" if healthy and not out["production_proof_any_verified_recent"]
                     else "VERIFIED" if out["production_proof_any_verified_recent"]
                     else "UNHEALTHY_OR_UNKNOWN")
    return out


# ---------------------------------------------------------------------- BIP
def witness_bip_pages():
    cond = {}
    try:
        project = cf_get(f"/accounts/{ACCOUNT_ID}/pages/projects/sekret-bip")
    except Exception as e:
        return {"status": "UNKNOWN", "error": str(e)[:300], "conditions": {"live_read": "FAIL"}}
    source = project.get("source") or {}
    cfg = source.get("config") or {}
    observed = {
        "name": project.get("name"),
        "source_type": source.get("type"),
        "repo_owner": cfg.get("owner"),
        "repo_name": cfg.get("repo_name"),
        "domains": project.get("domains") or [],
        "production_branch": project.get("production_branch") or cfg.get("production_branch"),
        "production_deployments_enabled": cfg.get("production_deployments_enabled"),
        "preview_deployment_setting": cfg.get("preview_deployment_setting"),
    }
    cond["project_name"] = "PASS" if observed["name"] == "sekret-bip" else "FAIL"
    cond["source_type_github"] = "PASS" if observed["source_type"] == "github" else "FAIL"
    cond["repo_owner_jussray"] = "PASS" if observed["repo_owner"] == "jussray" else "FAIL"
    cond["repo_name_sekret_bip"] = "PASS" if observed["repo_name"] == "Sekret-Bip" else "FAIL"
    cond["canonical_domain_present"] = "PASS" if "app.sekretbip.net" in observed["domains"] else "FAIL"
    cond["production_branch_main"] = "PASS" if observed["production_branch"] == "main" else "FAIL"
    cond["production_deployments_enabled"] = "PASS" if observed["production_deployments_enabled"] is True else "FAIL"
    cond["preview_setting_valid"] = "PASS" if observed["preview_deployment_setting"] in ("all", "none", "custom") else "FAIL"
    return {"status": "PASS" if all(v == "PASS" for v in cond.values()) else "FAIL",
            "conditions": cond, "observed": observed}


# ------------------------------------------------------------------ PROMPTOS
PROMPTOS_PROOF_WORKFLOW = 375826219  # Runtime Provider Proof


def witness_promptos():
    out = {"config_note": "PROMPTOS_PUBLIC_URL / PROMPTOS_PROVIDER_URL variables and the "
                          "PROMPTOS_AI_OPERATOR_KEY secret are founder-side and NOT witnessable "
                          "from this seat; only the workflow's public run state is reported."}
    try:
        main_sha = http_json(f"{GH}/repos/jussray/promptos/commits/main")["sha"]
        runs = http_json(f"{GH}/repos/jussray/promptos/actions/workflows/"
                         f"{PROMPTOS_PROOF_WORKFLOW}/runs?per_page=10").get("workflow_runs", [])
    except Exception as e:
        out.update(status="UNKNOWN", error=str(e)[:200])
        return out
    out["repo_main_head"] = main_sha
    out["recent_runs"] = [{"run_id": r["id"], "head_sha": r["head_sha"],
                            "conclusion": r.get("conclusion"), "created_at": r.get("created_at")}
                           for r in runs[:5]]
    on_main = [r for r in runs if r["head_sha"] == main_sha]
    if not runs:
        out["status"] = "NO_RUNS"
    elif not on_main:
        out["status"] = "NO_RUN_ON_CURRENT_MAIN"
        out["latest_run_conclusion"] = runs[0].get("conclusion")
        out["latest_run_head"] = runs[0]["head_sha"]
    else:
        c = on_main[0].get("conclusion")
        out["status"] = {"success": "GREEN_ON_MAIN", "failure": "RED_ON_MAIN"}.get(c, (c or "PENDING").upper())
        out["latest_on_main_run_id"] = on_main[0]["id"]
    return out


# --------------------------------------------------------------------- MAIN
def flatten(section, prefix=""):
    flat = {}
    if isinstance(section, dict):
        for k, v in section.items():
            if k in ("conditions",) and isinstance(v, dict):
                for ck, cv in v.items():
                    flat[f"{prefix}{ck}"] = cv
            elif k in ("status", "live_release_matches_main_head", "production_healthy",
                       "production_proof_any_verified_recent"):
                flat[f"{prefix}{k}"] = v
    return flat


def main():
    previous = None
    if STATE_PATH.exists():
        try:
            previous = json.loads(STATE_PATH.read_text())
        except Exception:
            previous = None
    state = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "mode": "read-only",
        "thinktank_access": witness_thinktank(),
        "storyengine": witness_storyengine(),
        "bip_pages": witness_bip_pages(),
        "bip_workers_builds": {
            "status": "NOT_WITNESSABLE",
            "note": "Workers Builds branch-authority half requires a USER-SCOPED Cloudflare token "
                    "(CLOUDFLARE_WORKERS_BUILDS_API_TOKEN in the Production environment). Not "
                    "readable from this seat — restated every run by design; silence is not an option.",
        },
        "promptos": witness_promptos(),
        "unwitnessable_halves": [
            "StoryEngine STORYENGINE_PRODUCTION_ORIGIN env value (founder-side) — coherence witnessed instead",
            "Bip Workers Builds authority (needs user-scoped token, founder-side)",
            "promptos runtime config values + operator secret (founder-side)",
            "THINK-TANK repo CI secret health (the live boundary is witnessed; the CI token itself is founder-side)",
        ],
    }
    # diff vs previous
    changes = []
    if previous is None:
        changes.append("BASELINE: first witness run — no previous state to diff against.")
    else:
        for section in ("thinktank_access", "storyengine", "bip_pages", "promptos"):
            old = flatten(previous.get(section, {}), "")
            new = flatten(state.get(section, {}), "")
            for key in sorted(set(old) | set(new)):
                if old.get(key) != new.get(key):
                    changes.append(f"{section}.{key}: {old.get(key)} -> {new.get(key)}")
    state["changes_vs_previous"] = changes
    summary = [
        f"THINK-TANK Access boundary: {state['thinktank_access']['status']}",
        f"StoryEngine: production healthy={state['storyengine'].get('production_healthy')}, "
        f"live==main head: {state['storyengine'].get('live_release_matches_main_head')}, "
        f"Production Proof verified recently: {state['storyengine'].get('production_proof_any_verified_recent')} "
        f"-> {state['storyengine']['status']}",
        f"Bip Pages authority: {state['bip_pages']['status']} | Bip Workers Builds: NOT_WITNESSABLE (user-scoped token, founder-side)",
        f"promptos Runtime Provider Proof: {state['promptos']['status']} (config values founder-side, not witnessable)",
    ]
    state["summary"] = summary
    STATE_PATH.write_text(json.dumps(state, indent=2) + "\n")
    print("\n".join(summary))
    print("CHANGES:", json.dumps(changes, indent=1))
    print(f"state -> {STATE_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
