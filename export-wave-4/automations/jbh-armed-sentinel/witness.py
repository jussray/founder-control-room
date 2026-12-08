#!/usr/bin/env python3
"""JBH armed-state drift witness (READ-ONLY).

Scheduled read-only witness over the whole JBH live-commerce armed-state
stack. It never writes Cloudflare settings, never re-applies flips, and
never prints secret values (secret bindings are reported by PRESENCE only;
plain_text config values are recorded because they are configuration, not
credentials).

Born 2026-12-02 under Ray's never-fail-twice law: on 2026-12-01 a storefront
deploy silently wiped the settings-level JBH_JUSSPAY_LIVE_ENABLED=true flip
(the repo pins "false" by design), and the 2026-11-28 arming had set a legacy
flag (JBH_LIVE_CHARGES_APPROVED) the current approval code does not read.
Both were discovered a day+ later by accident. This witness reports DRIFT
the day it happens. Diagnosis: ~/workspace/fixall-20261202/jbh-health/DIAGNOSIS.md

Output: rewrites ~/workspace/jbh-armed-sentinel/state.json with the full
observed state and prints a JSON report to stdout including a field-level
`changes` diff against the previous state.json (empty on the baseline run).
Exit code 0 whenever the witness itself ran; per-check failures are data.
"""
import importlib.util
import json
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

# --------------------------------------------------------------------------
# EXPECTED CONFORMING STATE (per DIAGNOSIS.md FIX section, 2026-12-02)
# --------------------------------------------------------------------------
ACCOUNT_ID = "9b59861bd1747cf7525571b4c51d2aa0"
STOREFRONT_WORKER = "jussbeautifulhair-site"
CORE_WORKER = "jusspay"
RECEIVER_WORKER = "jbh-private-payment-control"
SITE = "https://jussbeautifulhair.com"

EXPECTED = {
    # Storefront: settings-level flip; repo wrangler.toml pins "false" by
    # design, so this must be re-applied after EVERY storefront deploy.
    "storefront.JBH_JUSSPAY_LIVE_ENABLED": "true",
    # Core founder approval (jbhFounderApproved, src/jbh-live-policy.mjs).
    # These are plain config strings, not credentials.
    "core.JBH_FOUNDER_LIVE_APPROVAL": "approved-v1",
    "core.JBH_LIVE_EMERGENCY_STATE": "clear-v1",
    # Core private live-receipt lane enable flag (plain).
    "core.JBH_PRIVATE_LIVE_RECEIPTS_ENABLED": "true",
    # Legacy flag: the repo release-check contract requires it to stay
    # 'false' (production config preserved unchanged by design). The current
    # approval code does not read it. Recorded so a flip is seen, either way.
    "core.JBH_LIVE_CHARGES_APPROVED": "false",
}
# Bindings whose VALUES are secrets: presence only, never values.
PRESENCE_CORE = ["JBH_PRIVATE_LIVE_RECEIPT_SECRET"]
PRESENCE_RECEIVER = [
    "JBH_JUSSPAY_LIVE_RECEIPTS_ENABLED",
    # The release-check contract (scripts/check-jbh-release.mjs) requires the
    # shared receipt secret on the receiver under THIS name:
    # secret(receiver, 'JBH_JUSSPAY_LIVE_RECEIPT_SECRET'). Corrected
    # 2026-12-02 — the sentinel previously checked a name the contract
    # never uses, which would have reported the secret missing forever.
    "JBH_JUSSPAY_LIVE_RECEIPT_SECRET",
    "DATABASE_URL",
    "JBH_LIVE_AUTHORITY_DATABASE_URL",
]
VENDOR_WINDOW_DAYS = 7
# JBH_VENDOR_SALES_AUTHORITY is secret-typed in production, so verifiedAt is
# unreadable via the settings API. Last known stamp (2026-11-28 arming, per
# DIAGNOSIS.md) is used as a PRESUMED stamp and labeled as such.
VENDOR_LAST_KNOWN_STAMP_ISO = "2026-11-28T13:15:00-05:00"

STATE_PATH = "/home/hatch/workspace/jbh-armed-sentinel/state.json"
CF_SETTINGS_HELPER = (
    "/home/hatch/workspace/custom-connectors/custom.legacy-cloudflare"
    "/bin/cf_worker_settings.py"
)

# --------------------------------------------------------------------------
# Cloudflare settings read (via the existing connector helper; GET only)
# --------------------------------------------------------------------------
_spec = importlib.util.spec_from_file_location("cf_worker_settings", CF_SETTINGS_HELPER)
cfws = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(cfws)


def get_bindings(script_name):
    """Return {name: binding_dict} for a worker, or raise on API failure."""
    out = cfws.call(
        "GET", f"/accounts/{ACCOUNT_ID}/workers/scripts/{script_name}/settings"
    )
    if not out.get("success"):
        raise RuntimeError(f"settings read failed for {script_name}: {out.get('errors')}")
    result = out["result"]
    return {b.get("name"): b for b in result.get("bindings", [])}


def plain_value(bindings, name):
    """Plain-text value of a binding, or None if absent / not plain_text."""
    b = bindings.get(name)
    if not b:
        return None
    if b.get("type") == "plain_text":
        return b.get("text")
    return None


def presence(bindings, name):
    return name in bindings


# --------------------------------------------------------------------------
# Public HTTP probes (read-only GETs)
# --------------------------------------------------------------------------
def probe(url):
    req = urllib.request.Request(url, headers={"User-Agent": "jbh-armed-sentinel/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            body = resp.read().decode("utf-8", "replace")
            return resp.status, body
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception as e:  # network failure is data, not a crash
        return None, f"ERROR: {e}"


def probe_json(url):
    status, body = probe(url)
    try:
        return status, json.loads(body)
    except Exception:
        return status, None


# --------------------------------------------------------------------------
# Vendor authority freshness
# --------------------------------------------------------------------------
def parse_stamp(value):
    """Parse a verifiedAt stamp: ISO string or epoch (s or ms)."""
    if value is None:
        return None
    if isinstance(value, (int, float)):
        ts = value / 1000.0 if value > 1e12 else float(value)
        return datetime.fromtimestamp(ts, tz=timezone.utc)
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    return None


def vendor_freshness(bindings, now):
    b = bindings.get("JBH_VENDOR_SALES_AUTHORITY")
    if not b:
        return {"present": False, "status": "absent"}
    stamp = None
    source = None
    if b.get("type") == "plain_text" and b.get("text"):
        try:
            parsed = json.loads(b["text"])
            stamp = parse_stamp(parsed.get("verifiedAt"))
            source = "live plain_text binding"
        except Exception:
            stamp = None
    if stamp is None:
        stamp = parse_stamp(VENDOR_LAST_KNOWN_STAMP_ISO)
        source = "PRESUMED last-known stamp (binding is secret-typed; verifiedAt unreadable)"
    if stamp is None:
        return {"present": True, "status": "unknown", "binding_type": b.get("type")}
    age_days = (now - stamp).total_seconds() / 86400.0
    return {
        "present": True,
        "binding_type": b.get("type"),
        "verified_at": stamp.isoformat(),
        "stamp_source": source,
        "age_days": round(age_days, 2),
        "days_remaining": round(VENDOR_WINDOW_DAYS - age_days, 2),
        "window_days": VENDOR_WINDOW_DAYS,
        "status": "fresh" if age_days <= VENDOR_WINDOW_DAYS else "LAPSED",
    }


# --------------------------------------------------------------------------
# Witness run
# --------------------------------------------------------------------------
def run():
    now = datetime.now(timezone.utc)
    state = {"checked_at": now.isoformat(), "checks": {}, "errors": []}
    checks = state["checks"]

    # --- Storefront worker ---
    try:
        sf = get_bindings(STOREFRONT_WORKER)
        checks["storefront.JBH_JUSSPAY_LIVE_ENABLED"] = plain_value(
            sf, "JBH_JUSSPAY_LIVE_ENABLED"
        )
    except Exception as e:
        state["errors"].append(f"storefront settings: {e}")
        checks["storefront.JBH_JUSSPAY_LIVE_ENABLED"] = None

    status, version = probe_json(f"{SITE}/version")
    checks["storefront.version_http"] = status
    checks["storefront.deployed_sha"] = (
        version.get("sha") if isinstance(version, dict) else None
    )

    # --- Core jusspay worker ---
    try:
        core = get_bindings(CORE_WORKER)
        checks["core.RELEASE_SHA"] = plain_value(core, "RELEASE_SHA")
        checks["core.JBH_LIVE_CHARGES_APPROVED"] = plain_value(
            core, "JBH_LIVE_CHARGES_APPROVED"
        )
        checks["core.JBH_FOUNDER_LIVE_APPROVAL"] = plain_value(
            core, "JBH_FOUNDER_LIVE_APPROVAL"
        )
        checks["core.JBH_LIVE_EMERGENCY_STATE"] = plain_value(
            core, "JBH_LIVE_EMERGENCY_STATE"
        )
        checks["core.JBH_PRIVATE_LIVE_RECEIPTS_ENABLED"] = plain_value(
            core, "JBH_PRIVATE_LIVE_RECEIPTS_ENABLED"
        )
        for name in PRESENCE_CORE:
            checks[f"core.present.{name}"] = presence(core, name)
        state["vendor_authority"] = vendor_freshness(core, now)
    except Exception as e:
        state["errors"].append(f"core settings: {e}")
        state["vendor_authority"] = {"present": None, "status": "read-error"}

    # --- Receiver worker (presence only) ---
    try:
        recv = get_bindings(RECEIVER_WORKER)
        for name in PRESENCE_RECEIVER:
            checks[f"receiver.present.{name}"] = presence(recv, name)
    except Exception as e:
        state["errors"].append(f"receiver settings: {e}")

    # --- Public probes ---
    status, catalog = probe_json(f"{SITE}/api/commerce/catalog")
    checks["probe.catalog_http"] = status
    checks["probe.catalog_mode"] = catalog.get("mode") if isinstance(catalog, dict) else None
    checks["probe.catalog_products"] = (
        len(catalog.get("products", [])) if isinstance(catalog, dict) else None
    )
    status, live = probe_json(f"{SITE}/api/jusspay/live/checkout")
    checks["probe.live_checkout_http"] = status
    checks["probe.live_checkout_enabled"] = live.get("enabled") if isinstance(live, dict) else None
    checks["probe.live_checkout_mode"] = live.get("mode") if isinstance(live, dict) else None

    # --- Conformance ---
    verdicts = {}
    for key, expected in EXPECTED.items():
        actual = checks.get(key)
        verdicts[key] = {"expected": expected, "actual": actual, "ok": actual == expected}
    for name in PRESENCE_CORE:
        key = f"core.present.{name}"
        verdicts[key] = {"expected": True, "actual": checks.get(key), "ok": checks.get(key) is True}
    for name in PRESENCE_RECEIVER:
        key = f"receiver.present.{name}"
        verdicts[key] = {"expected": True, "actual": checks.get(key), "ok": checks.get(key) is True}
    vend = state.get("vendor_authority", {})
    verdicts["vendor_authority_freshness"] = {
        "expected": "fresh (<=7d)",
        "actual": vend.get("status"),
        "ok": vend.get("status") == "fresh",
    }
    verdicts["probe.live_checkout"] = {
        "expected": {"enabled": True, "mode": "live"},
        "actual": {
            "enabled": checks.get("probe.live_checkout_enabled"),
            "mode": checks.get("probe.live_checkout_mode"),
        },
        "ok": checks.get("probe.live_checkout_enabled") is True
        and checks.get("probe.live_checkout_mode") == "live",
    }
    verdicts["probe.catalog"] = {
        "expected": "mode != jusspay_unavailable and products > 0",
        "actual": {
            "mode": checks.get("probe.catalog_mode"),
            "products": checks.get("probe.catalog_products"),
        },
        "ok": checks.get("probe.catalog_mode") not in (None, "jusspay_unavailable")
        and (checks.get("probe.catalog_products") or 0) > 0,
    }
    state["verdicts"] = verdicts
    state["conforming"] = all(v["ok"] for v in verdicts.values()) and not state["errors"]
    state["failing"] = [k for k, v in verdicts.items() if not v["ok"]]

    # --- Diff vs previous state ---
    changes = []
    try:
        with open(STATE_PATH) as f:
            prev = json.load(f)
        prev_checks = prev.get("checks", {})
        for key in sorted(set(prev_checks) | set(checks)):
            if prev_checks.get(key) != checks.get(key):
                changes.append(
                    {"field": key, "from": prev_checks.get(key), "to": checks.get(key)}
                )
        pv, nv = prev.get("vendor_authority", {}), state["vendor_authority"]
        if pv.get("status") != nv.get("status") or pv.get("verified_at") != nv.get("verified_at"):
            changes.append(
                {"field": "vendor_authority", "from": pv.get("status"), "to": nv.get("status")}
            )
        if prev.get("conforming") != state["conforming"]:
            changes.append(
                {"field": "conforming", "from": prev.get("conforming"), "to": state["conforming"]}
            )
        state["previous_checked_at"] = prev.get("checked_at")
    except FileNotFoundError:
        changes = [{"field": "__baseline__", "from": None, "to": "baseline established"}]
    except Exception as e:
        state["errors"].append(f"previous-state diff: {e}")
    state["changes"] = changes

    with open(STATE_PATH, "w") as f:
        json.dump(state, f, indent=1)

    summary = [
        f"JBH armed-state witness @ {state['checked_at']}",
        f"conforming: {state['conforming']}",
        f"failing checks ({len(state['failing'])}): " + ", ".join(state["failing"]),
        f"vendor authority: {vend.get('status')} "
        f"(days_remaining={vend.get('days_remaining')}, source={vend.get('stamp_source')})",
        f"catalog: mode={checks.get('probe.catalog_mode')} "
        f"products={checks.get('probe.catalog_products')}; "
        f"live/checkout: http={checks.get('probe.live_checkout_http')} "
        f"enabled={checks.get('probe.live_checkout_enabled')} "
        f"mode={checks.get('probe.live_checkout_mode')}",
        f"changes vs previous run: {len(changes)}",
    ]
    state["summary"] = summary
    print("\n".join(summary))
    print(json.dumps({"conforming": state["conforming"], "failing": state["failing"],
                      "changes": changes, "vendor_authority": state["vendor_authority"],
                      "errors": state["errors"]}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(run())
