#!/bin/sh
# Fixed, trusted diagnostic only. Never accept an executable, path or task.
set -eu
if [ "$#" -ne 0 ]; then
  echo 'This probe accepts no arguments.' >&2
  exit 2
fi
cd /
exec /usr/bin/env -i PATH=/usr/bin:/bin /usr/bin/python3 -ISB - <<'PY'
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile

# Only this literal runs in the namespaces. Do not substitute candidate code.
probe = r"""
import json, os, socket, sys
from pathlib import Path

marker = Path('/tmp/owb-probe-marker')
clean = not marker.exists()
marker.write_bytes(b'probe')
status = dict(line.split(':', 1) for line in Path('/proc/self/status').read_text().splitlines())
print(json.dumps({
    'new_temp': clean and marker.read_bytes() == b'probe',
    'canary_absent': not Path(sys.argv[1]).exists(),
    'clean_environment': set(os.environ) <= {'PATH', 'LC_CTYPE', 'PWD'}
                         and os.environ.get('PWD', '/tmp') == '/tmp',
    'private_namespaces': all(
        os.readlink('/proc/self/ns/' + key) != outer
        for key, outer in json.loads(sys.argv[2]).items()
    ),
    'loopback_only': {name for _, name in socket.if_nameindex()} == {'lo'},
    'no_ipv4_routes': len(Path('/proc/net/route').read_text().splitlines()) == 1,
    'no_host_mounts': not any(Path(p).exists() for p in (
        '/mnt', '/home', '/root', '/run', '/init', '/proc/sys/fs/binfmt_misc/WSLInterop'
    )),
    'readonly_usr': bool(os.statvfs('/usr').f_flag & os.ST_RDONLY),
    'unprivileged': os.geteuid() != 0 and int(status['CapEff'], 16) == 0
                    and int(status['NoNewPrivs']) == 1,
}))
"""

def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)

def run():
    require(os.geteuid() != 0, 'ordinary-user-required')
    bwrap = Path('/usr/bin/bwrap')
    require(bwrap.is_file() and not (bwrap.stat().st_mode & (stat.S_ISUID | stat.S_ISGID)),
            'non-setuid-bubblewrap-required')
    namespaces = {name: os.readlink('/proc/self/ns/' + name)
                  for name in ('user', 'mnt', 'pid', 'ipc', 'uts', 'net')}
    command = [
        str(bwrap), '--unshare-all', '--unshare-user', '--disable-userns',
        '--die-with-parent', '--new-session', '--cap-drop', 'ALL',
        '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin',
        '--ro-bind', '/usr', '/usr', '--symlink', 'usr/lib', '/lib',
        '--symlink', 'usr/lib64', '/lib64', '--symlink', 'usr/bin', '/bin',
        '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--chdir', '/tmp',
        '/usr/bin/python3', '-ISB', '-c', probe,
    ]
    # Outside controls must be visible to the launching process. Each run
    # must then lose both controls and start with an empty temporary mount.
    os.environ['OWB_TEST_CANARY'] = 'synthetic'
    with tempfile.NamedTemporaryFile(dir='/tmp', prefix='owb-probe-') as canary:
        require(Path(canary.name).is_file() and 'OWB_TEST_CANARY' in os.environ,
                'outside-controls-missing')
        for _ in range(2):
            result = subprocess.run(
                [*command, canary.name, json.dumps(namespaces)],
                stdin=subprocess.DEVNULL, capture_output=True, timeout=15,
            )
            require(result.returncode == 0, 'namespace-or-probe-failed')
            checks = json.loads(result.stdout)
            require(len(checks) == 9, 'incomplete-checks')
            for name, passed in checks.items():
                require(passed is True, 'failed-' + name)
    return checks

report = {'scope': 'trusted-linux-primitive', 'executionAuthorized': False}
try:
    report.update(checks=run(), passed=True, repetitions=2)
except RuntimeError as error:
    report.update(passed=False, reason=str(error))
except (OSError, ValueError, subprocess.SubprocessError):
    report.update(passed=False, reason='missing-prerequisite-or-failed-probe')
print(json.dumps(report, sort_keys=True))
sys.exit(0 if report['passed'] else 1)
PY
