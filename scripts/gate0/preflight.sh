#!/usr/bin/env bash
# Gate 0 preflight: no writes, no secret output, no cached origin/main acceptance.
set -euo pipefail
fail=0
check() {
  local name="$1"; shift
  if "$@" >/dev/null 2>&1; then
    printf 'PASS [%s]\n' "$name"
  else
    printf 'FAIL [%s]\n' "$name"
    fail=1
  fi
}
check git git --version
check repo-sha bash -c 'set -e; actual=$(git ls-remote --exit-code origin refs/heads/main); read -r sha ref <<< "$actual"; [[ "${FCR_GATE0_EXPECTED_MAIN_SHA:-}" =~ ^[0-9a-f]{40}$ && "$sha" == "$FCR_GATE0_EXPECTED_MAIN_SHA" && "$ref" == refs/heads/main ]] && git merge-base --is-ancestor "$sha" HEAD'
check node node -e 'if(Number(process.versions.node.split(".")[0])<22) process.exit(1)'
case "${FCR_GATE0_MODE:-C1}" in
  C1)
    check docker docker ps
    check supabase-cli supabase --version
    ;;
  C3)
    check isolated-cloud-config bash -c '[[ "${NODE_ENV:-}" == test && "${FCR_GATE0_TEST_PROJECT_REF:-}" =~ ^[a-z0-9]{20}$ && "$FCR_GATE0_TEST_PROJECT_REF" != oojzfmmywbvficgybaxd && "${SUPABASE_URL:-}" == "https://$FCR_GATE0_TEST_PROJECT_REF.supabase.co" && "${FCR_GATE0_CONFIRM_ISOLATED:-}" == true && "${FCR_REMOTE_MCP_OAUTH_ISSUER:-}" == "$SUPABASE_URL/auth/v1" ]]'
    ;;
  *) printf 'FAIL [unknown-mode]\n'; fail=1 ;;
esac
if [[ "$fail" == 0 ]]; then
  printf 'Preflight passed for %s; persistence remains unverified.\n' "${FCR_GATE0_MODE:-C1}"
else
  printf 'Preflight failed. Resolve the named check; do not close Gate 0.\n'
fi
exit "$fail"
