"""Advisory V3 audit of the existing exact portfolio checkout; never a release gate."""
import argparse
import json
import os
from pathlib import Path
import re

from source_binding import (
    ContractError, REPOS, committed_file, digest, exact_keys, git, matches,
    need, source_directory, strict_json,
)

CONTRACT_FILES = ('interface.json', 'requirements.json')


def inspect_checkout(manifest_bytes, policy, sources, expected_digest):
    result = {'schema': 'portfolio/v3-checkout-readiness@v1',
              'manifestSha256': digest(manifest_bytes), 'status': 'blocked',
              'authorizesPromotion': False, 'runtimeInteroperabilityTested': False,
              'providerAuthorityIndependentlyVerified': False}
    anchors, missing = {}, []
    try:
        need(matches(r'[0-9a-f]{64}', expected_digest) and
             result['manifestSha256'] == expected_digest, 'Manifest digest mismatch')
        manifest = strict_json(manifest_bytes)
        need(manifest['schemaVersion'] == 1 and type(manifest['schemaVersion']) is int and
             exact_keys(manifest['repositories'], REPOS), 'Invalid release manifest')
        need(policy['repositories'] == REPOS, 'Policy identity mismatch')
        recovery = policy.get('requiredRecoveryAncestors', {})
        need(isinstance(recovery, dict) and set(recovery) <= set(REPOS), 'Invalid recovery policy')
        recovery = {key: recovery.get(key, []) for key in REPOS}
        for key, repo in REPOS.items():
            pin = manifest['repositories'][key]
            need(exact_keys(pin, {'repository', 'commit'}) and pin['repository'] == repo and
                 matches(r'[0-9a-f]{40}', pin['commit']), 'Invalid selected source')
            sha = pin['commit']
            path = source_directory(sources, key, 'portfolio')
            need(path.is_dir() and not path.is_symlink(), 'Invalid source checkout')
            need(git(path, 'rev-parse', 'HEAD').strip() == sha.encode(), 'Stale checkout')
            need(git(path, 'rev-parse', '--is-shallow-repository').strip() == b'false', 'Shallow checkout')
            need(git(path, 'config', '--get-all', 'remote.origin.url').strip() in
                 {('https://github.com/' + repo).encode(), ('https://github.com/' + repo + '.git').encode()},
                 'Origin mismatch')
            grafts = git(path, 'rev-parse', '--path-format=absolute', '--git-path', 'info/grafts').decode().strip()
            need(not Path(grafts).exists(), 'Local grafts rejected')
            anchor = git(path, 'rev-parse', '--verify', 'origin/main^{commit}').decode().strip()
            need(matches(r'[0-9a-f]{40}', anchor), 'Invalid local main snapshot')
            git(path, 'merge-base', '--is-ancestor', sha, anchor)
            anchors[key] = anchor
            ancestors = recovery[key]
            need(isinstance(ancestors, list) and len(ancestors) <= 256 and
                 all(matches(r'[0-9a-f]{40}', item) for item in ancestors) and
                 len(set(ancestors)) == len(ancestors), 'Invalid recovery ancestors')
            for ancestor in ancestors:
                need(git(path, 'cat-file', '-t', ancestor).strip() == b'commit', 'Recovery ancestor not a commit')
                git(path, 'merge-base', '--is-ancestor', ancestor, sha)
    except (ContractError, OSError, KeyError, TypeError, AttributeError, UnicodeError):
        return {**result, 'reason': 'SOURCE_OR_POLICY_INVALID'}

    try:
        for key in REPOS:
            sha = manifest['repositories'][key]['commit']
            path = source_directory(sources, key, 'portfolio')
            for name in CONTRACT_FILES:
                if not git(path, 'ls-tree', '-z', sha, '--', name):
                    missing.append({'project': key, 'commit': sha, 'file': name})
                else:
                    committed_file(path, sha, name)
        if missing:
            return {**result, 'reason': 'MISSING_COMMITTED_CONTRACTS', 'missingContracts': missing}
        from schema_binding import audit_with_schemas
        proof = audit_with_schemas(manifest_bytes, sources, anchors, recovery, checkout_layout='portfolio')
        return {**result, 'status': 'offline_contracts_verified',
                'matchedEdges': proof['matchedEdges'], 'schemaArtifactsChecked': proof['schemaArtifactsChecked'],
                'recoveryAncestorsChecked': proof['recoveryAncestorsChecked'], 'sources': proof['sources']}
    except (ContractError, OSError, KeyError, TypeError, AttributeError, UnicodeError):
        return {**result, 'reason': 'CONTRACT_VALIDATION_FAILED'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sources', type=Path, required=True)
    parser.add_argument('--evidence', type=Path, required=True)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    coordinator = os.environ.get('EXPECTED_COORDINATOR_HEAD_SHA')
    run_id = os.environ.get('GITHUB_RUN_ID')
    need(matches(r'[0-9a-f]{40}', coordinator) and
         git(root, 'rev-parse', 'HEAD').strip() == coordinator.encode(), 'Coordinator head mismatch')
    need(matches(r'[0-9]+', run_id), 'Workflow run ID missing')
    manifest = (root / 'releases/portfolio-v0.1.0.json').read_bytes()
    policy = strict_json((root / 'release-policy/repositories.json').read_bytes())
    result = inspect_checkout(manifest, policy, args.sources, os.environ.get('EXPECTED_MANIFEST_SHA256'))
    result.update(coordinatorHead=coordinator, workflowRunId=run_id)
    args.evidence.parent.mkdir(parents=True, exist_ok=True)
    args.evidence.write_text(json.dumps(result, indent=2) + '\n')
    # A completed diagnostic is not a compatibility pass. The legacy mandatory gate remains unchanged.
    print('V3 ADVISORY ONLY: ' + result['status'] + ' — ' + result.get('reason', 'OFFLINE_ONLY'))


if __name__ == '__main__':
    main()
