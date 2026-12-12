import hashlib
import unittest
from portfolio_interface_candidate import validate, ContractError


class ContractTests(unittest.TestCase):
    def setUp(self):
        self.interfaces = {'storyengine': b'story-interface-v1', 'chiefAi': b'chief-interface-v1', 'sekretBip': b'bip-interface-v1'}
        h = lambda key: hashlib.sha256(self.interfaces[key]).hexdigest()
        self.requirements = {'storyengine': {'chiefAi': h('chiefAi')}, 'chiefAi': {'storyengine': h('storyengine'), 'sekretBip': h('sekretBip')}}

    def test_mutual_contracts_match_without_commit_cycle(self):
        result = validate(self.interfaces, self.requirements)
        self.assertEqual(result['matchedEdges'], 3)
        self.assertFalse(result['authorizesPromotion'])
        self.assertFalse(result['runtimeInteroperabilityTested'])

    def test_changed_interface_is_rejected(self):
        self.interfaces['chiefAi'] += b' changed'
        with self.assertRaises(ContractError):
            validate(self.interfaces, self.requirements)

    def test_missing_required_edge_is_rejected(self):
        del self.requirements['chiefAi']['storyengine']
        with self.assertRaises(ContractError):
            validate(self.interfaces, self.requirements)

    def test_unknown_edge_is_rejected(self):
        self.requirements['storyengine']['unknown'] = 'a' * 64
        with self.assertRaises(ContractError):
            validate(self.interfaces, self.requirements)

    def test_missing_interface_is_rejected(self):
        del self.interfaces['sekretBip']
        with self.assertRaises(ContractError):
            validate(self.interfaces, self.requirements)

    def test_malformed_digest_is_rejected(self):
        self.requirements['storyengine']['chiefAi'] = 'a' * 7
        with self.assertRaises(ContractError):
            validate(self.interfaces, self.requirements)

    def test_empty_interface_is_rejected(self):
        self.interfaces['chiefAi'] = b''
        self.requirements['storyengine']['chiefAi'] = hashlib.sha256(b'').hexdigest()
        with self.assertRaises(ContractError):
            validate(self.interfaces, self.requirements)
