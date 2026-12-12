import hashlib
import json
import unittest
from pathlib import Path
import test_source_binding as fixtures
from test_source_binding import raw
from source_binding import ContractError, REPOS, EDGES
from schema_binding import audit_with_schemas


class SchemaBindingTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.SourceBindingTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.request = raw({'$schema':'https://json-schema.org/draft/2020-12/schema','type':'object','properties':{'id':{'type':'string'}},'required':['id'],'additionalProperties':False})
        self.response = raw({'$schema':'https://json-schema.org/draft/2020-12/schema','type':'object','properties':{'ok':{'type':'boolean'}},'required':['ok'],'additionalProperties':False})
        self.install()

    def install(self):
        f = self.fixture
        f.interface = {k: raw({'schema':'portfolio/interface@v1','producer':k,'version':'1.0.0','operations':[{'name':'health','requestSchemaSha256':self.hash(self.request),'responseSchemaSha256':self.hash(self.response)}]}) for k in REPOS}
        for k in REPOS:
            p = f.root/k
            (p/'interface.json').write_bytes(f.interface[k])
            (p/'requirements.json').write_bytes(raw({'schema':'portfolio/requirements@v1','consumer':k,'peers':{t:self.hash(f.interface[t]) for t in EDGES[k]}}))
            (p/'schemas').mkdir(exist_ok=True)
            for schema in (self.request,self.response):
                (p/'schemas'/(self.hash(schema)+'.json')).write_bytes(schema)
            f.commit(k)

    @staticmethod
    def hash(data): return hashlib.sha256(data).hexdigest()

    def run_audit(self, recoveries=None):
        f = self.fixture
        return audit_with_schemas(raw(f.manifest), f.root, f.anchors, recoveries if recoveries is not None else {k:[] for k in REPOS})

    def test_schema_bytes_bound_to_exact_commits(self):
        r = self.run_audit()
        self.assertTrue(r['schemaArtifactsIndependentlyVerified'])
        self.assertEqual(r['schemaArtifactsChecked'], 6)
        self.assertFalse(r['runtimeInteroperabilityTested'])
        self.assertFalse(r['authorizesPromotion'])

    def test_missing_committed_schema_fails(self):
        f = self.fixture; (f.root/'chiefAi'/'schemas'/(self.hash(self.request)+'.json')).unlink(); f.commit('chiefAi')
        with self.assertRaises(ContractError): self.run_audit()

    def test_wrong_committed_bytes_fail(self):
        f = self.fixture; (f.root/'chiefAi'/'schemas'/(self.hash(self.request)+'.json')).write_bytes(self.response); f.commit('chiefAi')
        with self.assertRaises(ContractError): self.run_audit()

    def test_mutable_worktree_cannot_replace_schema(self):
        (self.fixture.root/'chiefAi'/'schemas'/(self.hash(self.request)+'.json')).write_bytes(b'{}')
        self.assertEqual(self.run_audit()['schemaArtifactsChecked'],6)

    def test_malformed_schema_even_when_correctly_hashed_fails(self):
        self.request = raw({'$schema':'https://json-schema.org/draft/2020-12/schema','type':'not-a-type'}); self.install()
        with self.assertRaises(ContractError): self.run_audit()

    def test_external_schema_reference_fails(self):
        self.request = raw({'$schema':'https://json-schema.org/draft/2020-12/schema','type':'object','properties':{'id':{'$ref':'https://example.invalid/schema'}}}); self.install()
        with self.assertRaises(ContractError): self.run_audit()

    def test_duplicate_key_schema_fails(self):
        self.request = b'{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","type":"string"}'; self.install()
        with self.assertRaises(ContractError): self.run_audit()

    def test_recovery_ancestor_checked(self):
        f = self.fixture; old = f.anchors['storyengine']; (f.root/'storyengine'/'witness').write_text('new'); f.commit('storyengine')
        r = self.run_audit({**{k:[] for k in REPOS},'storyengine':[old]})
        self.assertEqual(r['recoveryAncestorsChecked'],1)

    def test_unavailable_recovery_ancestor_fails(self):
        with self.assertRaises(ContractError): self.run_audit({**{k:[] for k in REPOS},'storyengine':['f'*40]})

    def test_missing_recovery_policy_rejected(self):
        with self.assertRaises(ContractError): self.run_audit({})

    def test_accepts_inert_root_identifier_used_by_storyengine(self):
        self.request = raw({'$schema':'https://json-schema.org/draft/2020-12/schema', '$id':'https://l99.local/schemas/shared_event_bus_schema.json', 'type':'object','additionalProperties':False})
        self.install()
        self.assertEqual(self.run_audit()['schemaArtifactsChecked'], 6)

    def test_root_identifier_does_not_enable_external_resolution(self):
        self.request = raw({'$schema':'https://json-schema.org/draft/2020-12/schema', '$id':'https://l99.local/schemas/shared_event_bus_schema.json', '$ref':'https://example.invalid/schema'})
        self.install()
        with self.assertRaises(ContractError): self.run_audit()

    def test_nested_identifiers_still_rejected(self):
        self.request = raw({'$schema':'https://json-schema.org/draft/2020-12/schema','type':'object','properties':{'id':{'$id':'https://example.invalid/schema','type':'string'}}})
        self.install()
        with self.assertRaises(ContractError): self.run_audit()

    def test_unsafe_root_identifiers_rejected(self):
        for identifier in ('relative.json','file:///etc/passwd','https://user:pass@example.invalid/schema','https://example.invalid/schema#fragment','https://example.invalid/schema?query=1','https://example.invalid:bad/schema','https://example.invalid/schema\n'):
            with self.subTest(identifier=identifier):
                self.request = raw({'$schema':'https://json-schema.org/draft/2020-12/schema','$id':identifier,'type':'object'})
                self.install()
                with self.assertRaises(ContractError): self.run_audit()
