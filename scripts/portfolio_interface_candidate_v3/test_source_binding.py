import hashlib
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from source_binding import audit, ContractError, REPOS, EDGES


def git(path, *args):
    return subprocess.check_output(['git', '-C', str(path), *args], stderr=subprocess.DEVNULL).decode().strip()


def raw(value):
    return json.dumps(value, sort_keys=True).encode()


class SourceBindingTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.anchors = {}
        self.manifest = {'schemaVersion': 1, 'release': 'synthetic-v2', 'repositories': {}}
        self.interface = {k: raw({'schema': 'portfolio/interface@v1', 'producer': k, 'version': '1.0.0', 'operations': [{'name': 'health', 'requestSchemaSha256': 'a'*64, 'responseSchemaSha256': 'b'*64}]}) for k in REPOS}
        for k, repo in REPOS.items():
            p = self.root / k
            p.mkdir()
            git(p, 'init', '-q')
            git(p, 'config', 'user.email', 'fixture@example.invalid')
            git(p, 'config', 'user.name', 'Fixture')
            git(p, 'remote', 'add', 'origin', 'https://github.com/' + repo)
            (p / 'interface.json').write_bytes(self.interface[k])
            (p / 'requirements.json').write_bytes(raw({'schema': 'portfolio/requirements@v1', 'consumer': k, 'peers': {t: hashlib.sha256(self.interface[t]).hexdigest() for t in EDGES[k]}}))
            self.commit(k)

    def commit(self, key):
        p = self.root / key
        git(p, 'add', '.')
        git(p, 'commit', '-qm', 'fixture')
        sha = git(p, 'rev-parse', 'HEAD')
        self.manifest['repositories'][key] = {'repository': REPOS[key], 'commit': sha}
        self.anchors[key] = sha
        return sha

    def run_audit(self):
        return audit(raw(self.manifest), self.root, self.anchors)

    def test_exact_commits_and_interface_edges(self):
        result = self.run_audit()
        self.assertEqual(result['matchedEdges'], 3)
        self.assertEqual(len(result['sources']), 3)
        self.assertFalse(result['authorizesPromotion'])
        self.assertFalse(result['runtimeInteroperabilityTested'])
        self.assertEqual(result['manifestSha256'], hashlib.sha256(raw(self.manifest)).hexdigest())

    def test_dirty_worktree_cannot_substitute_interface(self):
        (self.root / 'chiefAi' / 'interface.json').write_bytes(b'not the committed contract')
        self.assertEqual(self.run_audit()['matchedEdges'], 3)

    def test_new_commit_with_wrong_interface_fails(self):
        p = self.root / 'chiefAi' / 'interface.json'
        value = json.loads(p.read_bytes()); value['version'] = '2.0.0'; p.write_bytes(raw(value))
        self.commit('chiefAi')
        with self.assertRaises(ContractError): self.run_audit()

    def test_unapproved_descendant_rejected(self):
        previous = self.anchors['chiefAi']
        (self.root / 'chiefAi' / 'extra').write_text('changed')
        self.commit('chiefAi'); self.anchors['chiefAi'] = previous
        with self.assertRaises(ContractError): self.run_audit()

    def test_wrong_origin_rejected(self):
        git(self.root / 'chiefAi', 'remote', 'set-url', 'origin', 'https://github.com/other/repo')
        with self.assertRaises(ContractError): self.run_audit()

    def test_duplicate_json_key_rejected(self):
        with self.assertRaises(ContractError): audit(b'{"schemaVersion":1,"schemaVersion":1}', self.root, self.anchors)

    def test_requirements_duplicate_peer_rejected(self):
        p = self.root / 'storyengine' / 'requirements.json'
        digest = hashlib.sha256(self.interface['chiefAi']).hexdigest()
        p.write_text('{"schema":"portfolio/requirements@v1","consumer":"storyengine","peers":{"chiefAi":"'+digest+'","chiefAi":"'+digest+'"}}')
        self.commit('storyengine')
        with self.assertRaises(ContractError): self.run_audit()

    def test_noncontract_bytes_even_with_matching_digest_rejected(self):
        bad = b'{}'
        (self.root / 'chiefAi' / 'interface.json').write_bytes(bad); self.commit('chiefAi')
        p = self.root / 'storyengine' / 'requirements.json'; data = json.loads(p.read_bytes()); data['peers']['chiefAi'] = hashlib.sha256(bad).hexdigest(); p.write_bytes(raw(data)); self.commit('storyengine')
        with self.assertRaises(ContractError): self.run_audit()

    def test_symlink_interface_rejected(self):
        p = self.root / 'chiefAi' / 'interface.json'; p.unlink(); p.symlink_to('requirements.json'); self.commit('chiefAi')
        with self.assertRaises(ContractError): self.run_audit()

    def test_short_sha_rejected(self):
        self.manifest['repositories']['chiefAi']['commit'] = self.anchors['chiefAi'][:7]
        with self.assertRaises(ContractError): self.run_audit()

    def test_missing_anchor_rejected(self):
        del self.anchors['chiefAi']
        with self.assertRaises(ContractError): self.run_audit()

    def test_undeclared_dependency_from_bip_rejected(self):
        p = self.root / 'sekretBip' / 'requirements.json'; value = json.loads(p.read_bytes()); value['peers']['chiefAi'] = hashlib.sha256(self.interface['chiefAi']).hexdigest(); p.write_bytes(raw(value)); self.commit('sekretBip')
        with self.assertRaises(ContractError): self.run_audit()
