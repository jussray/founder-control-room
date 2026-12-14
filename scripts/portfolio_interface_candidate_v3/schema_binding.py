"""Candidate-only schema and recovery checks. No release or runtime authority."""
from urllib.parse import urlsplit
import re
from jsonschema import Draft202012Validator
from jsonschema.exceptions import SchemaError
from referencing.jsonschema import DRAFT202012
from source_binding import (
    ContractError, REPOS, audit, committed_file, digest, exact_keys,
    git, matches, need, strict_json, source_directory,
)

DIALECT = 'https://json-schema.org/draft/2020-12/schema'


def valid_root_identifier(value):
    if not isinstance(value, str) or not re.fullmatch(r'https://[A-Za-z0-9.-]+(?::[0-9]+)?/[A-Za-z0-9._~/-]+', value):
        return False
    try:
        parts = urlsplit(value)
        return bool(parts.hostname) and (parts.port is None or 0 < parts.port <= 65535)
    except ValueError:
        return False


def verify_schema(data, expected_digest):
    need(digest(data) == expected_digest, 'Schema artifact digest mismatch')
    document = strict_json(data)
    need(isinstance(document, dict) and document.get('$schema') == DIALECT,
         'Explicit supported JSON Schema dialect required')
    try:
        Draft202012Validator.check_schema(document)
    except (SchemaError, RecursionError):
        raise ContractError('Invalid JSON Schema artifact') from None
    # Candidate supports self-contained schemas only; reference resolution must
    # never load an untrusted resource or silently substitute another schema.
    pending = [document]
    while pending:
        node = pending.pop()
        if isinstance(node, dict):
            need(not ({'$ref', '$dynamicRef', '$recursiveRef', '$vocabulary'} & set(node)),
                 'Schema references or custom vocabularies are unsupported')
            if '$id' in node:
                need(node is document and valid_root_identifier(node['$id']),
                     'Only inert absolute HTTPS root schema identifiers are supported')
            if '$schema' in node:
                need(node['$schema'] == DIALECT, 'Unsupported nested dialect')
            # Follow schema-bearing positions, not property-name maps or literal data.
            pending.extend(DRAFT202012.subresources_of(node))


def audit_with_schemas(manifest_bytes, sources, approved_anchors, required_recovery_ancestors, *, checkout_layout='keys'):
    need(exact_keys(required_recovery_ancestors, REPOS), 'Recovery policy must cover each repository')
    result = audit(manifest_bytes, sources, approved_anchors, checkout_layout=checkout_layout)
    manifest = strict_json(manifest_bytes)
    schema_count = recovery_count = 0
    for key in REPOS:
        path = source_directory(sources, key, checkout_layout)
        sha = manifest['repositories'][key]['commit']
        ancestors = required_recovery_ancestors[key]
        need(isinstance(ancestors, list) and len(ancestors) <= 256 and
             all(matches(r'[0-9a-f]{40}', item) for item in ancestors) and
             len(set(ancestors)) == len(ancestors), 'Invalid required recovery ancestor list')
        for ancestor in ancestors:
            need(git(path, 'cat-file', '-t', ancestor).strip() == b'commit',
                 'Recovery ancestor must be a commit')
            git(path, 'merge-base', '--is-ancestor', ancestor, sha)
            recovery_count += 1
        interface = strict_json(committed_file(path, sha, 'interface.json'))
        checked = set()
        for operation in interface['operations']:
            for field in ('requestSchemaSha256', 'responseSchemaSha256'):
                fingerprint = operation[field]
                if fingerprint in checked:
                    continue
                artifact = committed_file(path, sha, 'schemas/' + fingerprint + '.json')
                verify_schema(artifact, fingerprint)
                checked.add(fingerprint)
        schema_count += len(checked)
    return {**result, 'schema':'portfolio/offline-source-audit@v2',
            'schemaArtifactsIndependentlyVerified':True,
            'schemaArtifactsChecked':schema_count, 'recoveryAncestorsChecked':recovery_count,
            'recoveryPolicyIndependentlyVerified':False}
