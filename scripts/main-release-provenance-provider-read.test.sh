#!/usr/bin/env bash
set -euo pipefail
source scripts/main-release-provenance-provider-read.sh
sleep() { :; }
gh() {
  [[ "$1 $2 $3" == 'api --method GET' ]] || return 98
  if [[ "$failure" == retry && "$attempt" == 3 ]]; then
    printf '%s\n' '{"commit":{"sha":"fresh"}}'
    return 0
  fi
  printf '%s\n' 'failed body is not evidence'
  case "$failure" in
    retry) if [[ "$attempt" == 1 ]]; then printf '%s\n' 'gh: Server Error (HTTP 502)' >&2; else printf '%s\n' 'gh: Server Error (HTTP 503)' >&2; fi ;;
    exhausted) printf '%s\n' 'gh: Server Error (HTTP 504)' >&2 ;;
    denied) printf '%s\n' 'gh: Forbidden (HTTP 403)' >&2 ;;
    limited) printf '%s\n' 'gh: Too Many Requests (HTTP 429)' >&2 ;;
  esac
  return 1
}
for failure in retry exhausted denied limited; do
  # Capture diagnostics separately from normal verification output.
  diag=$(fcr_provenance_get main-ref repos/owner/repo/branches/main 2>&1 >/dev/null || :)
  if result=$(fcr_provenance_get main-ref repos/owner/repo/branches/main 2>/dev/null); then
    [[ "$failure" == retry && "$result" == '{"commit":{"sha":"fresh"}}' ]]
    [[ "$(grep -c '^FCR_PROVENANCE_PROVIDER_READ_RETRY' <<< "$diag")" == 2 ]]
  else
    [[ "$failure" != retry && -z "$result" ]]
    if [[ "$failure" == exhausted ]]; then
      [[ "$diag" == *'FCR_PROVENANCE_PROVIDER_READ_FAILED stage=main-ref attempt=3' ]]
    else
      [[ "$diag" == 'FCR_PROVENANCE_PROVIDER_READ_FAILED stage=main-ref attempt=1' ]]
    fi
  fi
done
if fcr_provenance_get main-ref repos/owner/repo/issues; then exit 1; fi
if fcr_provenance_get main-ref repos/owner/repo/branches/main --method POST; then exit 1; fi
printf '%s\n' '6 FCR provider retry contract cases passed'
