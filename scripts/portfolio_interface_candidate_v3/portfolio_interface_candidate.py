"""Offline review prototype; not a release gate or proof of runtime compatibility."""
import hashlib
import re

REQUIRED = {
    'storyengine': {'chiefAi'},
    'chiefAi': {'storyengine', 'sekretBip'},
}
PROJECTS = {'storyengine', 'chiefAi', 'sekretBip'}


class ContractError(ValueError):
    pass


def validate(interfaces, requirements):
    if not isinstance(interfaces, dict) or set(interfaces) != PROJECTS:
        raise ContractError('Unexpected or missing interface producer')
    if not isinstance(requirements, dict) or set(requirements) != set(REQUIRED):
        raise ContractError('Unexpected or missing interface consumer')
    if any(not isinstance(value, bytes) or not value for value in interfaces.values()):
        raise ContractError('Interface content must be nonempty bytes')
    digests = {key: hashlib.sha256(value).hexdigest() for key, value in interfaces.items()}
    matched = 0
    for consumer, targets in REQUIRED.items():
        declared = requirements[consumer]
        if not isinstance(declared, dict) or set(declared) != targets:
            raise ContractError('Unexpected or missing peer edge')
        for target in sorted(targets):
            expected = declared[target]
            if not isinstance(expected, str) or not re.fullmatch(r'[0-9a-f]{64}', expected):
                raise ContractError('Invalid peer digest')
            if expected != digests[target]:
                raise ContractError('Peer interface digest mismatch')
            matched += 1
    return {'matchedEdges': matched, 'authorizesPromotion': False,
            'runtimeInteroperabilityTested': False}
