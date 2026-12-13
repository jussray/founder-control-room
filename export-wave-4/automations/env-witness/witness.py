#!/usr/bin/env python3
"""Weekly TRACKED-.env PORTFOLIO WITNESS — read-only recurrence guard (Ray, 2026-12-02).

Born under Ray's never-fail-twice law. The failure class: a repo tracks a real
`.env` file at its root while the only "protection" is a .gitignore rule (which
does not apply to already-tracked files) or no rule at all. Three repos were
caught by hand in the 2026-12-02 ecosystem audit (juss-co-ai-studio PUBLIC,
truth-compass private, truth-weaver despite a correct .gitignore). Untrack
PRs fix the instances; this witness is the guard that catches the NEXT one
the week it lands instead of at the next audit.

WHAT IT CHECKS (per repo, default branch root only): whether a file named
exactly `.env`, or `.env.<anything>` other than `.env.example`, appears in the
root tree listing — i.e. is TRACKED at the default branch's HEAD. Root-level
only is the failure class; deeper paths are a stated limit (see REPORT.md).
Branch tips are NOT scanned (default branch only).

READ-ONLY. It never reads the .env CONTENTS (names only, from the tree
listing), never untracks, never edits anything. The only write is its own
state.json next to this script.

RATE-LIMIT DISCIPLINE: calls are paced; on a 429 / rate-limit signal the run
stops cleanly, saves the progress made so far, and reports partial coverage.
It never claims an all-clear on repos it did not read.

OUTPUT CONTRACT: prints NOTHING when the portfolio state is unchanged and
clean (full coverage). Prints a structured alert when (a) any repo newly
shows a tracked .env (including a recurrence, or a new env file in an
already-flagged repo), (b) a previously flagged repo clears, or (c) coverage
was partial — one line naming the unread count. `--verbose` prints a full
summary regardless (manual runs / proof only; the cron uses default mode).
Exit code 0 whenever the witness itself ran (mirrors the sibling witnesses);
nonzero only on witness-internal failure (bad config, state unwritable).
"""
import argparse
import json
import re
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
STATE_PATH = HERE / "state.json"
DEFAULT_MATRIX = Path.home() / "workspace/ecosystem-build-20261202/matrix.json"
OWNER = "jussray"
GH_BIN = "/opt/hatch/bin/github"
PACE_SECONDS = 1.2          # spacing between connector calls
CALL_TIMEOUT = 90           # seconds per connector call
TRANSIENT_RETRY_PAUSE = 5   # one retry for non-429 errors

CLEAN = "CLEAN"
TRACKED = "TRACKED_ENV"
UNREAD = "UNREAD"


def is_env_name(name):
    """The failure class: `.env` or `.env.<anything>`, except example files.

    Example/template files are the portfolio's correct model (FCR tracks
    only those): `.env.example` itself and any `.env.*.example` variant
    (e.g. `.env.local.example`) are templates, never real env files.
    """
    if name == ".env":
        return True
    if name.startswith(".env.") and not name.endswith(".example"):
        return True
    return False


def load_repo_list(matrix_path):
    data = json.loads(Path(matrix_path).read_text())
    owner = data.get("owner", OWNER)
    names = []
    for entry in data.get("repos", []):
        raw = entry.get("repo") if isinstance(entry, dict) else str(entry)
        if not raw:
            continue
        if "/" in raw:  # matrix mixes bare names and owner/name forms
            o, raw = raw.split("/", 1)
            owner = o or owner
        names.append(raw)
    return owner, names


def root_file_names(owner, repo):
    """One paced connector read: root listing of the default branch.

    Returns (file_names, error_string). error_string is None on success;
    the string 'RATE_LIMIT' when GitHub signals a 429 / rate limit.
    """
    args = json.dumps({"owner": owner, "repo": repo, "path": ""})
    out = subprocess.run(
        [GH_BIN, "call-read-tool", "--name", "get_file_contents",
         "--arguments-json", args],
        capture_output=True, text=True, timeout=CALL_TIMEOUT,
    )
    blob = (out.stdout or "") + "\n" + (out.stderr or "")
    try:
        payload = json.loads(out.stdout)
    except Exception:
        payload = None
    if not (payload and payload.get("ok")):
        # Failure path only: a successful listing legitimately contains SHAs
        # and sizes with "429" as a substring, so rate-limit markers are
        # matched here, never against a good payload.
        low = blob.lower()
        if (re.search(r"\b429\b", blob) or "rate limit" in low
                or "rate_limit" in low or "too many requests" in low):
            return None, "RATE_LIMIT"
        if payload is None:
            return None, f"unparseable connector output: {blob.strip()[:200]}"
        return None, f"connector error: {json.dumps(payload)[:300]}"
    try:
        text = payload["result"]["content"][0]["text"]
        entries = json.loads(text)
    except Exception as e:
        return None, f"listing parse failed: {e}"
    if not isinstance(entries, list):
        return None, "listing was not a list (single-file root?)"
    return [e.get("name") for e in entries if e.get("type") == "file"], None


def scan_repo(owner, repo):
    names, err = root_file_names(owner, repo)
    if err and err != "RATE_LIMIT":
        time.sleep(TRANSIENT_RETRY_PAUSE)
        names, err = root_file_names(owner, repo)  # one measured retry
    if err == "RATE_LIMIT":
        return None, "RATE_LIMIT"
    if err:
        return {"verdict": UNREAD, "files": [], "error": err[:300]}, None
    env_files = sorted(n for n in names if n and is_env_name(n))
    if env_files:
        return {"verdict": TRACKED, "files": env_files, "error": None}, None
    return {"verdict": CLEAN, "files": [], "error": None}, None


def main():
    ap = argparse.ArgumentParser(description="Tracked-.env portfolio witness (read-only)")
    ap.add_argument("--matrix", default=str(DEFAULT_MATRIX),
                    help="matrix.json supplying the repo list (configurable)")
    ap.add_argument("--repos", default=None,
                    help="comma-separated repo list overriding the matrix (testing)")
    ap.add_argument("--verbose", action="store_true",
                    help="print a full summary even when nothing changed")
    args = ap.parse_args()

    if args.repos:
        owner, repos = OWNER, [r.strip() for r in args.repos.split(",") if r.strip()]
    else:
        owner, repos = load_repo_list(args.matrix)

    previous = None
    if STATE_PATH.exists():
        try:
            previous = json.loads(STATE_PATH.read_text())
        except Exception:
            previous = None
    prev_repos = (previous or {}).get("repos", {})
    baseline = previous is None

    now = datetime.now(timezone.utc)
    today = now.date().isoformat()
    state_repos = {}
    scanned = 0
    unread = 0
    stop_reason = None

    for i, repo in enumerate(repos):
        if i:
            time.sleep(PACE_SECONDS)
        result, fatal = scan_repo(owner, repo)
        if fatal == "RATE_LIMIT":
            stop_reason = "rate_limit_429"
            # Everything not yet scanned keeps its previous verdict if it has
            # one, else UNREAD; coverage is partial and is reported as such.
            for rest in repos[i:]:
                prev = prev_repos.get(rest)
                if prev:
                    state_repos[rest] = prev
                else:
                    state_repos[rest] = {"verdict": UNREAD, "files": [],
                                         "first_seen": {},
                                         "error": "not reached (rate-limit stop)"}
                unread += 1
            break
        scanned += 1
        prev = prev_repos.get(repo, {})
        first_seen = dict(prev.get("first_seen", {}))
        if result["verdict"] == TRACKED:
            for f in result["files"]:
                first_seen.setdefault(f, today)
        elif result["verdict"] == UNREAD:
            unread += 1
        state_repos[repo] = {
            "verdict": result["verdict"],
            "files": result["files"],
            "first_seen": first_seen,
            "last_checked": now.isoformat(),
            "error": result["error"],
        }

    coverage = "partial" if stop_reason or unread else "complete"
    state = {
        "generated_at": now.isoformat(),
        "mode": "read-only",
        "source": "matrix.json repo list" if not args.repos else "--repos override",
        "owner": owner,
        "last_run": {
            "coverage": coverage,
            "repos_configured": len(repos),
            "repos_scanned": scanned,
            "repos_unread": unread,
            "stop_reason": stop_reason,
            "baseline": baseline,
        },
        "repos": state_repos,
    }

    # ---- diff vs previous state -> alert lines
    # (On a baseline run the BASELINE block below names every flagged repo;
    # per-file NEW lines would only duplicate it.)
    alerts = []
    for repo in ([] if baseline else repos):
        new = state_repos.get(repo, {})
        old = prev_repos.get(repo, {})
        nv, ov = new.get("verdict"), old.get("verdict")
        if nv == TRACKED and ov != TRACKED:
            for f in new.get("files", []):
                fs = new.get("first_seen", {}).get(f, today)
                note = "" if fs == today else f" (RECURRENCE — first ever seen {fs})"
                alerts.append(f"NEW TRACKED .env: {repo}: {f} — first seen {fs}{note}")
        elif nv == TRACKED and ov == TRACKED:
            for f in sorted(set(new.get("files", [])) - set(old.get("files", []))):
                alerts.append(f"NEW TRACKED .env FILE in already-flagged repo: {repo}: {f} "
                              f"— first seen {new.get('first_seen', {}).get(f, today)}")
        elif nv == CLEAN and ov == TRACKED:
            alerts.append(f"CLEARED: {repo} — previously tracked {', '.join(old.get('files', []))} "
                          f"no longer tracked at the default-branch root")
    flagged_now = sorted(r for r in repos
                         if state_repos.get(r, {}).get("verdict") == TRACKED)

    state["flagged_now"] = flagged_now
    state["alerts"] = alerts
    STATE_PATH.write_text(json.dumps(state, indent=2) + "\n")

    # ---- output contract
    lines = []
    if baseline and flagged_now:
        lines.append(f"ENV WITNESS BASELINE — {today}: {len(flagged_now)} repo(s) with a "
                     f"tracked .env at the default-branch root:")
        for repo in flagged_now:
            rec = state_repos[repo]
            lines.append(f"  TRACKED_ENV: {repo}: {', '.join(rec['files'])} "
                         f"(first seen {', '.join(rec['first_seen'].get(f, today) for f in rec['files'])})")
    if alerts:
        if not (baseline and flagged_now):
            lines.append(f"ENV WITNESS ALERT — {today}")
        lines.extend(alerts)
    if coverage == "partial":
        lines.append(f"COVERAGE PARTIAL: {unread} of {len(repos)} repos unread this run"
                     + (f" (stopped: {stop_reason})" if stop_reason else "")
                     + " — no all-clear is claimed for unread repos.")

    if lines:
        print("\n".join(lines))
    elif args.verbose:
        print(f"ENV WITNESS — {today}: no changes; {len(repos)} repos scanned, "
              f"coverage {coverage}, flagged: {flagged_now or 'none'}")
    if args.verbose:
        print(f"scanned {scanned}/{len(repos)}; unread {unread}; "
              f"flagged now: {flagged_now}; state -> {STATE_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
