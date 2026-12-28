#!/usr/bin/env bash
set -euo pipefail
source scripts/main-release-provenance-provider-read.sh
sleep() { :; }
gh() {
  [[ "$1 $2 $3" == 'api --method GET' ]] || return 98
  if [[ ( "$failure" == retry && "$attempt" == 3 ) || ( "$failure" == late && "$attempt" == 5 ) ]]; then
    printf '%s\n' '{"commit":{"sha":"fresh"}}'
    return 0
  fi
  printf '%s\n' 'failed body is not evidence'
  case "$failure" in
    retry|late) if [[ "$attempt" == 1 ]]; then printf '%s\n' 'gh: Server Error (HTTP 502)' >&2; else printf '%s\n' 'gh: Server Error (HTTP 503)' >&2; fi ;;
    exhausted) printf '%s\n' 'gh: Server Error (HTTP 504)' >&2 ;;
    denied) printf '%s\n' 'gh: Forbidden (HTTP 403)' >&2 ;;
    limited) printf '%s\n' 'gh: Too Many Requests (HTTP 429)' >&2 ;;
  esac
  return 1
}
for failure in retry late exhausted denied limited; do
  # Capture diagnostics separately from normal verification output.
  diag=$(fcr_provenance_get main-ref repos/owner/repo/branches/main 2>&1 >/dev/null || :)
  if result=$(fcr_provenance_get main-ref repos/owner/repo/branches/main 2>/dev/null); then
    [[ ( "$failure" == retry || "$failure" == late ) && "$result" == '{"commit":{"sha":"fresh"}}' ]]
    if [[ "$failure" == late ]]; then expected_retries=4; else expected_retries=2; fi
    [[ "$(grep -c '^FCR_PROVENANCE_PROVIDER_READ_RETRY' <<< "$diag")" == "$expected_retries" ]]
  else
    [[ "$failure" != retry && "$failure" != late && -z "$result" ]]
    if [[ "$failure" == exhausted ]]; then
      [[ "$diag" == *'FCR_PROVENANCE_PROVIDER_READ_FAILED stage=main-ref attempt=5 http=504' ]]
    else
      [[ "$diag" == 'FCR_PROVENANCE_PROVIDER_READ_FAILED stage=main-ref attempt=1 http='* ]]
    fi
  fi
done
if fcr_provenance_get main-ref repos/owner/repo/issues; then exit 1; fi
if fcr_provenance_get main-ref repos/owner/repo/branches/main --method POST; then exit 1; fi
printf '%s\n' '7 FCR provider retry contract cases passed'
