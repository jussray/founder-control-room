"""Offline candidate audit. Trusted anchors must be independently obtained by caller."""
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path
from portfolio_interface_candidate import validate, ContractError, REQUIRED

REPOS = {'storyengine': 'jussray/StoryEngine', 'chiefAi': 'jussray/chief-ai-machine', 'sekretBip': 'jussray/Sekret-Bip'}
EDGES = {key: REQUIRED.get(key, set()) for key in REPOS}
CHECKOUT_NAMES = {'keys': {key: key for key in REPOS},
                  'portfolio': {'storyengine': 'StoryEngine', 'chiefAi': 'chief-ai-machine', 'sekretBip': 'Sekret-Bip'}}
LIMIT = 256 * 1024


def need(condition, message):
    if not condition:
        raise ContractError(message)


def matches(pattern, value):
    return isinstance(value, str) and re.fullmatch(pattern, value) is not None


def digest(data):
    return hashlib.sha256(data).hexdigest()


def strict_json(data):
    need(isinstance(data, bytes) and 0 < len(data) <= LIMIT, 'Invalid JSON size')
    def unique(pairs):
        result = {}
        for key, value in pairs:
            need(key not in result, 'Duplicate JSON key')
            result[key] = value
        return result
    def reject_constant(_):
        raise ContractError('Invalid JSON constant')
    try:
        return json.loads(data.decode('utf-8'), object_pairs_hook=unique, parse_constant=reject_constant)
    except (ValueError, UnicodeError, RecursionError):
        raise ContractError('Invalid or duplicate-key JSON') from None


def exact_keys(value, keys):
    return isinstance(value, dict) and set(value) == set(keys)


def git(path, *args):
    # Prevent inherited Git environment from selecting a different object store/ref.
    env = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
    env.update(GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL=os.devnull, GIT_TERMINAL_PROMPT='0', GIT_NO_LAZY_FETCH='1', GIT_OPTIONAL_LOCKS='0')
    try:
        result = subprocess.run(['git', '--no-replace-objects', '-C', str(path), *args], env=env, capture_output=True, timeout=15, check=False)
    except (OSError, subprocess.TimeoutExpired):
        raise ContractError('Git audit unavailable') from None
    need(result.returncode == 0, 'Git audit failed')
    return result.stdout


def committed_file(path, sha, name):
    entry = git(path, 'ls-tree', '-z', sha, '--', name)
    match = re.fullmatch(rb'100(?:644|755) blob ([0-9a-f]{40})\t' + re.escape(name.encode()) + rb'\x00', entry)
    need(match is not None, 'Missing or nonregular contract file')
    blob = match.group(1).decode()
    size = int(git(path, 'cat-file', '-s', blob))
    need(0 < size <= LIMIT, 'Invalid contract blob size')
    data = git(path, 'cat-file', 'blob', blob)
    need(len(data) == size, 'Contract blob size mismatch')
    return data


def verify_interface(raw, project):
    val = strict_json(raw)
    need(exact_keys(val, {'schema','producer','version','operations'}), 'Invalid interface fields')
    need(val['schema'] == 'portfolio/interface@v1' and val['producer'] == project, 'Invalid interface identity')
    need(matches(r'(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)', val['version']), 'Invalid interface version')
    need(isinstance(val['operations'], list) and 0 < len(val['operations']) <= 256, 'Invalid operation inventory')
    seen = set()
    for op in val['operations']:
        need(exact_keys(op, {'name','requestSchemaSha256','responseSchemaSha256'}), 'Invalid operation fields')
        name = op['name']
        need(matches(r'[A-Za-z][A-Za-z0-9_.-]{0,127}', name) and name not in seen, 'Invalid or duplicate operation')
        seen.add(name)
        need(all(matches(r'[0-9a-f]{64}', op[k]) for k in ('requestSchemaSha256','responseSchemaSha256')), 'Invalid schema digest')
    return val['version']


def source_directory(sources, key, checkout_layout):
    need(isinstance(checkout_layout, str) and checkout_layout in CHECKOUT_NAMES, 'Unsupported checkout layout')
    return Path(sources) / CHECKOUT_NAMES[checkout_layout][key]


def audit(manifest_bytes, sources, approved_anchors, *, checkout_layout='keys'):
    manifest = strict_json(manifest_bytes)
    fields = {'schemaVersion','release','repositories'}
    need(isinstance(manifest, dict) and set(manifest) in (fields, fields | {'description'}), 'Invalid release manifest fields')
    if 'description' in manifest:
        need(isinstance(manifest['description'], str) and len(manifest['description']) <= 4096, 'Invalid release description')
    need(type(manifest['schemaVersion']) is int and manifest['schemaVersion'] == 1, 'Invalid release manifest version')
    need(matches(r'[A-Za-z0-9][A-Za-z0-9._-]{0,127}', manifest['release']), 'Invalid release ID')
    need(exact_keys(manifest['repositories'], REPOS) and exact_keys(approved_anchors, REPOS), 'Missing or unknown repository/anchor')
    interfaces, requirements, receipts = {}, {}, []
    for key, repo in REPOS.items():
        pin = manifest['repositories'][key]
        need(exact_keys(pin, {'repository','commit'}) and pin['repository'] == repo, 'Invalid repository identity')
        sha, anchor = pin['commit'], approved_anchors[key]
        need(all(matches(r'[0-9a-f]{40}', v) for v in (sha, anchor)), 'Full commit SHAs required')
        path = source_directory(sources, key, checkout_layout)
        need(path.is_dir() and not path.is_symlink(), 'Missing or symlinked source checkout')
        need(git(path, 'rev-parse', '--is-shallow-repository').strip() == b'false', 'Shallow history rejected')
        # This validates configured origin only, not live provider identity.
        need(git(path, 'config', '--get-all', 'remote.origin.url').strip() in {('https://github.com/' + repo).encode(), ('https://github.com/' + repo + '.git').encode()}, 'Origin mismatch')
        for obj in (sha, anchor):
            need(git(path, 'cat-file', '-t', obj).strip() == b'commit', 'Commit object required')
        # Grafts can falsify ancestry even when replacement objects are disabled.
        grafts = git(path, 'rev-parse', '--path-format=absolute', '--git-path', 'info/grafts').decode().strip()
        need(not Path(grafts).exists(), 'Local grafts rejected')
        git(path, 'merge-base', '--is-ancestor', sha, anchor)
        interface = committed_file(path, sha, 'interface.json')
        raw_req = committed_file(path, sha, 'requirements.json')
        version = verify_interface(interface, key)
        req = strict_json(raw_req)
        need(exact_keys(req, {'schema','consumer','peers'}) and req['schema'] == 'portfolio/requirements@v1' and req['consumer'] == key, 'Invalid consumer manifest')
        need(exact_keys(req['peers'], EDGES[key]), 'Missing or unknown peer edge')
        interfaces[key] = interface
        if key in REQUIRED:
            requirements[key] = req['peers']
        receipts.append({'project':key, 'repository':repo, 'commit':sha, 'callerSuppliedApprovedAnchor':anchor, 'interfaceVersion':version, 'interfaceSha256':digest(interface), 'requirementsSha256':digest(raw_req)})
    return {**validate(interfaces, requirements), 'schema':'portfolio/offline-source-audit@v1', 'manifestSha256':digest(manifest_bytes), 'sources':receipts, 'providerAuthorityIndependentlyVerified':False, 'schemaArtifactsIndependentlyVerified':False}
