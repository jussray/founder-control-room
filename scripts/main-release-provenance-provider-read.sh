#!/usr/bin/env bash
# shellcheck shell=bash
# GET-only GitHub CLI read retry. Never forward partial output as evidence.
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
  local attempt result output
  for attempt in 1 2 3; do
    if output=$(gh api --method GET -H 'Accept: application/vnd.github+json' \
      -H 'X-GitHub-Api-Version: 2022-11-28' "$endpoint" "$@" \
      2>&1); then
      printf '%s\n' "$output"
      return
    else
      result=$?
    fi
    if ! grep -Eq '^gh: .*\(HTTP (502|503|504)\)$' <<< "$output" || (( attempt == 3 )); then
      printf 'FCR_PROVENANCE_PROVIDER_READ_FAILED stage=%s attempt=%s\n' "$stage" "$attempt" >&2
      return "$result"
    fi
    printf 'FCR_PROVENANCE_PROVIDER_READ_RETRY stage=%s attempt=%s\n' "$stage" "$attempt" >&2
    sleep "$attempt" || return 1
  done
)
