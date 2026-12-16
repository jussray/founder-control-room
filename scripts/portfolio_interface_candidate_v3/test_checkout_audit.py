"""Synthetic exact-commit regressions; no credentials or product data."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from source_binding import REPOS, EDGES, CHECKOUT_NAMES, digest
from checkout_audit import inspect_checkout


class CheckoutAuditTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.manifest = {'schemaVersion': 1, 'release': 'test', 'repositories': {}}
        self.policy = {'repositories': REPOS, 'requiredRecoveryAncestors': {}}
        for key, repo in REPOS.items():
            path = self.path(key)
            path.mkdir()
            self.git(path, 'init', '-q', '-b', 'main')
            self.git(path, 'config', 'user.name', 'Synthetic Test')
            self.git(path, 'config', 'user.email', 'test@example.invalid')
            self.git(path, 'remote', 'add', 'origin', 'https://github.com/' + repo + '.git')
            (path / 'README.md').write_text('synthetic\n')
            self.commit(key)

    def path(self, key):
        return self.root / CHECKOUT_NAMES['portfolio'][key]

    @staticmethod
    def git(path, *args):
        return subprocess.check_output(['git', '-C', str(path), *args], text=True).strip()

    def commit(self, key):
        path = self.path(key)
        self.git(path, 'add', '.')
        self.git(path, 'commit', '-qm', 'synthetic fixture')
        sha = self.git(path, 'rev-parse', 'HEAD')
        self.git(path, 'update-ref', 'refs/remotes/origin/main', sha)
        self.manifest['repositories'][key] = {'repository': REPOS[key], 'commit': sha}

    @staticmethod
    def raw(value):
        return json.dumps(value, sort_keys=True).encode()

    def audit(self):
        manifest = self.raw(self.manifest)
        return inspect_checkout(manifest, self.policy, self.root, digest(manifest))

    def install_contracts(self):
        schema = self.raw({'$schema': 'https://json-schema.org/draft/2020-12/schema', 'type': 'object'})
        fingerprint = digest(schema)
        interfaces = {key: self.raw({'schema': 'portfolio/interface@v1', 'producer': key,
            'version': '1.0.0', 'operations': [{'name': 'synthetic', 'requestSchemaSha256': fingerprint,
            'responseSchemaSha256': fingerprint}]}) for key in REPOS}
        for key in REPOS:
            path = self.path(key)
            (path / 'interface.json').write_bytes(interfaces[key])
            (path / 'requirements.json').write_bytes(self.raw({'schema': 'portfolio/requirements@v1',
                'consumer': key, 'peers': {peer: digest(interfaces[peer]) for peer in EDGES[key]}}))
            (path / 'schemas').mkdir()
            (path / 'schemas' / (fingerprint + '.json')).write_bytes(schema)
            self.commit(key)

    def test_all_missing_contracts_reported_without_release_authority(self):
        result = self.audit()
        self.assertEqual(result['status'], 'blocked')
        self.assertEqual(result['reason'], 'MISSING_COMMITTED_CONTRACTS')
        self.assertEqual(len(result['missingContracts']), 6)
        self.assertFalse(result['authorizesPromotion'])
        self.assertFalse(result['runtimeInteroperabilityTested'])

    def test_uncommitted_files_do_not_fill_missing_contracts(self):
        (self.path('storyengine') / 'interface.json').write_text('{}')
        self.assertEqual(len(self.audit()['missingContracts']), 6)

    def test_stale_checkout_is_blocked(self):
        path = self.path('chiefAi')
        (path / 'README.md').write_text('new')
        self.git(path, 'add', '.')
        self.git(path, 'commit', '-qm', 'new')
        self.assertEqual(self.audit()['reason'], 'SOURCE_OR_POLICY_INVALID')

    def test_wrong_digest_blocks(self):
        result = inspect_checkout(self.raw(self.manifest), self.policy, self.root, '0' * 64)
        self.assertEqual(result['reason'], 'SOURCE_OR_POLICY_INVALID')
        self.assertFalse(result['authorizesPromotion'])

    def test_complete_contracts_run_real_v3_validation(self):
        self.install_contracts()
        result = self.audit()
        self.assertEqual(result['status'], 'offline_contracts_verified')
        self.assertEqual(result['matchedEdges'], 3)
        self.assertEqual(result['schemaArtifactsChecked'], 3)
        self.assertFalse(result['authorizesPromotion'])
        self.assertFalse(result['runtimeInteroperabilityTested'])

    def test_mismatched_peer_digest_stays_blocked(self):
        self.install_contracts()
        path = self.path('chiefAi') / 'requirements.json'
        data = json.loads(path.read_text())
        data['peers']['storyengine'] = '0' * 64
        path.write_bytes(self.raw(data))
        self.commit('chiefAi')
        result = self.audit()
        self.assertEqual(result['reason'], 'CONTRACT_VALIDATION_FAILED')
        self.assertFalse(result['authorizesPromotion'])

    def test_invalid_origin_cannot_report_valid_inventory(self):
        self.git(self.path('sekretBip'), 'remote', 'set-url', 'origin', 'https://example.invalid/other')
        self.assertEqual(self.audit()['reason'], 'SOURCE_OR_POLICY_INVALID')

    def test_required_recovery_ancestor_cannot_be_skipped(self):
        self.policy['requiredRecoveryAncestors'] = {'storyengine': ['f' * 40]}
        self.assertEqual(self.audit()['reason'], 'SOURCE_OR_POLICY_INVALID')

    def test_nonregular_contract_rejected(self):
        (self.path('storyengine') / 'interface.json').symlink_to('README.md')
        self.commit('storyengine')
        self.assertEqual(self.audit()['reason'], 'CONTRACT_VALIDATION_FAILED')


if __name__ == '__main__':
    unittest.main()
