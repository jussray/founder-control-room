#!/usr/bin/env bash
# shellcheck shell=bash
# GET-only GitHub CLI read retry. Never forward partial output as evidence.
# Transient 502/503/504 only: 5 attempts with 1-4s backoff (2026-12-23 scheduled
# provenance run 51413233107 failed in this read on a head that had already passed
# push + schedule the same day). 403/429 stay fail-fast at attempt 1: a rate limit
# is a hard stop, never retried around.
fcr_provenance_get() (
  local stage="$1" endpoint="$2"
  case "$stage" in
    main-ref|target-pulls|successor-pulls) ;;
    *) return 2 ;;
  esac
  if [[ ! "$endpoint" =~ ^repos/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/(branches/main|commits/[0-9a-f]{40}/pulls)$ ]]; then
    return 2
  fi
  shift 2
  if (( $# )) && [[ "$# $*" != '2 --jq .commit.sha' ]]; then
    return 2
  fi
  local attempt result output http_code
  for attempt in 1 2 3 4 5; do
    if output=$(gh api --method GET -H 'Accept: application/vnd.github+json' \
      -H 'X-GitHub-Api-Version: 2022-11-28' "$endpoint" "$@" \
      2>&1); then
      printf '%s\n' "$output"
      return
    else
      result=$?
    fi
    if ! grep -Eq '^gh: .*\(HTTP (502|503|504)\)$' <<< "$output" || (( attempt == 5 )); then
      http_code="$(grep -Eo '\(HTTP [0-9]{3}\)' <<< "$output" | tail -n 1 | tr -dc '0-9' || true)"
      printf 'FCR_PROVENANCE_PROVIDER_READ_FAILED stage=%s attempt=%s http=%s\n' "$stage" "$attempt" "${http_code:-unknown}" >&2
      return "$result"
    fi
    printf 'FCR_PROVENANCE_PROVIDER_READ_RETRY stage=%s attempt=%s\n' "$stage" "$attempt" >&2
    sleep "$attempt" || return 1
  done
)
