import hashlib
import json
import unittest
from schema_binding import DIALECT, verify_schema
from source_binding import ContractError


def verify(fragment):
    data = json.dumps({'$schema': DIALECT, **fragment}).encode()
    verify_schema(data, hashlib.sha256(data).hexdigest())


class SchemaKeywordPositionTests(unittest.TestCase):
    def test_property_names_are_not_schema_keywords(self):
        verify({'properties': {'$id': {'type': 'string'}, '$ref': {'type': 'string'}}})

    def test_const_objects_are_literal_data(self):
        verify({'const': {'$ref': 'literal', '$id': 'literal'}})

    def test_examples_and_enum_are_literal_data(self):
        verify({'examples': [{'$dynamicRef': 'literal'}], 'enum': [{'$vocabulary': 'literal'}]})

    def test_actual_references_in_subschemas_are_rejected(self):
        bad = {'$ref': 'https://example.invalid/schema'}
        for fragment in ({'properties': {'field': bad}}, {'$defs': {'field': bad}},
                         {'items': bad}, {'prefixItems': [bad]}, {'allOf': [bad]},
                         {'dependentSchemas': {'field': bad}}, {'contentSchema': bad}):
            with self.subTest(fragment=fragment), self.assertRaises(ContractError):
                verify(fragment)

    def test_actual_nested_identifiers_are_rejected(self):
        with self.assertRaises(ContractError):
            verify({'properties': {'field': {'$id': 'https://example.invalid/schema'}}})

    def test_malformed_schema_is_rejected(self):
        with self.assertRaises(ContractError):
            verify({'properties': []})

    def test_boolean_subschemas_are_accepted(self):
        verify({'properties': {'allowed': True, 'blocked': False}})
