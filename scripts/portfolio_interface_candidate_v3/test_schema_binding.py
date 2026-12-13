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

    def test_literal_ref_property_names_and_const_data_are_not_schema_refs(self):
        self.request = raw({
            '$schema':'https://json-schema.org/draft/2020-12/schema',
            'type':'object',
            'properties':{
                '$ref':{'type':'string'},
                '$id':{'type':'string'},
                'literal':{'const':{'$ref':'literal data', '$id':'literal data'}}
            },
            'additionalProperties':False
        })
        self.install()
        result = self.run_audit()
        self.assertEqual(result['schemaArtifactsChecked'], 6)
        self.assertFalse(result['authorizesPromotion'])

    def test_actual_refs_in_definitions_still_fail_closed(self):
        self.request = raw({
            '$schema':'https://json-schema.org/draft/2020-12/schema',
            'type':'object',
            '$defs':{'external':{'$ref':'https://example.invalid/schema'}},
            'properties':{'x':{'type':'string'}}
        })
        self.install()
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

    def test_canonical_release_description_and_checkout_layout(self):
        f = self.fixture
        f.manifest['description'] = 'Frozen candidate; no release authority.'
        for key, name in {'storyengine':'StoryEngine','chiefAi':'chief-ai-machine','sekretBip':'Sekret-Bip'}.items():
            (f.root/key).rename(f.root/name)
        result = audit_with_schemas(raw(f.manifest), f.root, f.anchors,
                                    {k:[] for k in REPOS}, checkout_layout='portfolio')
        self.assertEqual(result['schemaArtifactsChecked'], 6)
        self.assertEqual(result['matchedEdges'], 3)
        self.assertFalse(result['authorizesPromotion'])
        self.assertFalse(result['runtimeInteroperabilityTested'])

    def test_invalid_release_description_rejected(self):
        for description in (False, {}, 'x' * 4097):
            with self.subTest(description=type(description).__name__):
                self.fixture.manifest['description'] = description
                with self.assertRaises(ContractError): self.run_audit()

    def test_unknown_layout_rejected(self):
        f = self.fixture
        with self.assertRaises(ContractError):
            audit_with_schemas(raw(f.manifest), f.root, f.anchors,
                               {k:[] for k in REPOS}, checkout_layout='guess')

    def test_manifest_unknown_fields_rejected(self):
        self.fixture.manifest['authorizesPromotion'] = True
        with self.assertRaises(ContractError): self.run_audit()
