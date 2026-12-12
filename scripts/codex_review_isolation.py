#!/usr/bin/env python3
"""Synthetic Linux isolation witness only; never executes repository candidate code."""
import ctypes
import errno
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile


class CapHeader(ctypes.Structure):
    _fields_ = [('version', ctypes.c_uint32), ('pid', ctypes.c_int)]


class CapData(ctypes.Structure):
    _fields_ = [('effective', ctypes.c_uint32), ('permitted', ctypes.c_uint32), ('inheritable', ctypes.c_uint32)]


def require(condition, name, checks):
    if not condition:
        raise RuntimeError('isolation check failed: ' + name)
    checks[name] = True


def child(root):
    checks = {}
    root = Path(root)
    libc = ctypes.CDLL(None, use_errno=True)
    require(os.getpid() == 1, 'pid_namespace', checks)
    interfaces = {line.split(':')[0].strip() for line in Path('/proc/net/dev').read_text().splitlines()[2:]}
    require(interfaces == {'lo'}, 'loopback_only', checks)
    require(dict(os.environ) == {'PATH': '/usr/bin:/bin', 'LC_ALL': 'C'}, 'minimal_environment', checks)
    external = str(root / 'external.txt')
    require(Path(external).read_text() == 'external fixture\n', 'external_fixture_present_before_chroot', checks)
    jail = root / 'jail'
    subprocess.run(['/usr/bin/mount', '--bind', str(root / 'policy'), str(jail / 'policy')], check=True)
    subprocess.run(['/usr/bin/mount', '-o', 'remount,bind,ro', str(jail / 'policy')], check=True)
    last_cap = int(Path('/proc/sys/kernel/cap_last_cap').read_text())
    for cap in range(last_cap + 1):
        if libc.prctl(24, cap, 0, 0, 0) != 0:  # PR_CAPBSET_DROP
            raise OSError(ctypes.get_errno(), 'capability bounding-set drop failed')
    os.chroot(jail)
    os.chdir('/')
    if libc.prctl(38, 1, 0, 0, 0) != 0:  # PR_SET_NO_NEW_PRIVS
        raise OSError(ctypes.get_errno(), 'no_new_privs failed')
    header = CapHeader(0x20080522, 0)
    data = (CapData * 2)()
    if libc.capset(ctypes.byref(header), ctypes.byref(data)) != 0:
        raise OSError(ctypes.get_errno(), 'capset failed')
    if libc.capget(ctypes.byref(header), ctypes.byref(data)) != 0:
        raise OSError(ctypes.get_errno(), 'capget failed')
    require(all(not (d.effective or d.permitted or d.inheritable) for d in data), 'capabilities_empty', checks)
    require(all(libc.prctl(23, cap, 0, 0, 0) == 0 for cap in range(last_cap + 1)), 'bounding_set_empty', checks)
    require(libc.prctl(39, 0, 0, 0, 0) == 1, 'no_new_privileges', checks)
    require(not Path(external).exists() and not Path('/proc').exists(), 'external_filesystem_hidden', checks)
    policy = Path('/policy/policy.txt')
    require(policy.read_text() == 'trusted fixture\n', 'policy_readable', checks)
    try:
        policy.write_text('must not write\n')
    except OSError as exc:
        require(exc.errno == errno.EROFS, 'policy_read_only', checks)
    else:
        raise RuntimeError('policy was writable')
    Path('/work/result.txt').write_text('synthetic result\n')
    require(Path('/work/result.txt').read_text() == 'synthetic result\n', 'workspace_writable', checks)
    print(json.dumps(checks, sort_keys=True))


def main():
    with tempfile.TemporaryDirectory(prefix='codex-isolation-') as directory:
        root = Path(directory)
        for name in ('policy', 'jail/policy', 'jail/work'):
            (root / name).mkdir(parents=True, exist_ok=True)
        (root / 'policy/policy.txt').write_text('trusted fixture\n')
        (root / 'external.txt').write_text('external fixture\n')
        result = subprocess.run([
            '/usr/bin/unshare', '--user', '--map-root-user', '--mount', '--net', '--pid', '--fork',
            '--propagation', 'private', sys.executable, '-I', '-B', str(Path(__file__).resolve()), '--child', str(root),
        ], env={'PATH': '/usr/bin:/bin', 'LC_ALL': 'C'}, close_fds=True, capture_output=True, text=True, timeout=30, check=True)
        checks = json.loads(result.stdout)
        expected = {'pid_namespace', 'loopback_only', 'minimal_environment', 'external_fixture_present_before_chroot',
                    'capabilities_empty', 'bounding_set_empty', 'no_new_privileges', 'external_filesystem_hidden',
                    'policy_readable', 'policy_read_only', 'workspace_writable'}
        require(set(checks) == expected and all(value is True for value in checks.values()), 'complete_child_receipt', checks)
        require((root / 'policy/policy.txt').read_text() == 'trusted fixture\n' and (root / 'external.txt').read_text() == 'external fixture\n', 'host_fixtures_unchanged', checks)
        require((root / 'jail/work/result.txt').read_text() == 'synthetic result\n', 'workspace_result_observed', checks)
        print(json.dumps({'contract': 'codex-synthetic-isolation@v1', 'checks': checks, 'candidateExecuted': False,
                          'repairAuthorized': False, 'productionVerified': False}, sort_keys=True))


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--child':
        child(sys.argv[2])
    elif len(sys.argv) == 1:
        main()
    else:
        raise SystemExit('unsupported arguments')
