#!/bin/sh
# Prepare trusted Ubuntu x86_64 runtime files only. No candidate execution.
set -eu
if [ "$#" -ne 0 ]; then
    echo 'This command accepts no arguments.' >&2
    exit 2
fi
cd /
exec /usr/bin/env -i PATH=/usr/bin:/bin /usr/bin/python3 -ISB - <<'PY'
import hashlib, json, os, platform, pwd, shutil, stat, subprocess, tarfile, tempfile
from pathlib import Path

version = 'v22.23.5'
# https://nodejs.org/en/blog/release/v22.23.5
archive_sha = 'cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8'
stem = f'node-{version}-linux-x64'
url = f'https://nodejs.org/dist/{version}/{stem}.tar.xz'
def require(test, message):
    if not test:
        raise SystemExit(message)

def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()

require(os.getuid() == os.geteuid() != 0 and platform.machine() == 'x86_64',
        'Requires an ordinary user on x86_64 Linux')
os.umask(0o077)
home = Path(pwd.getpwuid(os.getuid()).pw_dir)
parent = home / '.local/share/owb-runtime'
parent.mkdir(parents=True, exist_ok=True)
require(parent.resolve() == parent and parent.stat().st_uid == os.getuid()
        and parent.stat().st_mode & 0o022 == 0, 'Unsafe runtime parent')
target = parent / ('node-' + version)
manifest = parent / (target.name + '.json')
dirs = ('usr', 'usr/bin', 'lib64', 'lib', 'lib/x86_64-linux-gnu',
        'dev', 'proc', 'tmp', 'workspace', 'app')
libs = ('libdl.so.2', 'libstdc++.so.6', 'libm.so.6', 'libgcc_s.so.1',
        'libpthread.so.0', 'libc.so.6')
loader = 'lib64/ld-linux-x86-64.so.2'
libpaths = [loader, *('lib/x86_64-linux-gnu/' + name for name in libs)]
node = 'usr/bin/node'
files = {node, *libpaths}
def inventory(root):
    found = {str(p.relative_to(root)) for p in root.rglob('*')}
    require(found == set(dirs) | files, 'Unexpected runtime inventory')
    for rel in ('', *dirs, *files):
        path = root / rel
        meta = path.lstat()
        require(meta.st_uid == os.getuid() and stat.S_IMODE(meta.st_mode) == 0o555,
                'Unsafe runtime permissions')
        require((stat.S_ISREG(meta.st_mode) and meta.st_nlink == 1) if rel in files
                else stat.S_ISDIR(meta.st_mode), 'Unexpected runtime file type')
    return {rel: digest(root / rel) for rel in sorted(files)}

def probe(root):
    check = """
const fs = require('node:fs');
const {stripTypeScriptTypes} = require('node:module');
if (process.version !== 'v22.23.5' ||
    !stripTypeScriptTypes('const a: number = 3;').includes('= 3') ||
    ['/home','/mnt','/run','/etc','/bin/sh'].some(p=>fs.existsSync(p)) ||
    process.getuid() === 0 || !fs.readFileSync('/proc/self/status','utf8').match(/^NoNewPrivs:\\s+1$/m))
  process.exit(1);
try {fs.writeFileSync('/usr/bin/.probe',''); process.exit(1)} catch (e) {if(e.code!=='EROFS') throw e}
"""
    bwrap = Path('/usr/bin/bwrap')
    require(not bwrap.stat().st_mode & (stat.S_ISUID | stat.S_ISGID), 'Require non-setuid bwrap')
    subprocess.run([str(bwrap),'--unshare-all','--unshare-user','--disable-userns',
        '--die-with-parent','--new-session','--cap-drop','ALL','--clearenv',
        '--ro-bind',str(root),'/','--proc','/proc','--dev','/dev','--tmpfs','/tmp',
        '--chdir','/tmp','/usr/bin/node','--no-warnings','-e',check],
        stdin=subprocess.DEVNULL, check=True, timeout=20)

with tempfile.TemporaryDirectory(dir=parent) as work:
    stage = Path(work)
    archive = parent / (stem + '.tar.xz')
    if not archive.exists():
        download = stage / 'download'
        subprocess.run(['/usr/bin/curl','-q','-fsS','--max-time','120','--proto','=https',
                        url,'-o',str(download)],check=True)
        require(digest(download) == archive_sha, 'Node archive SHA-256 mismatch')
        download.rename(archive)
    require(not archive.is_symlink() and digest(archive) == archive_sha,
            'Node archive SHA-256 mismatch')
    root = stage / 'runtime'
    root.mkdir()
    for d in dirs:
        (root / d).mkdir()
    with tarfile.open(archive,'r|xz') as tf:
        for m in tf:
            if m.name == stem + '/bin/node':
                require(m.isfile() and 0 < m.size < 200_000_000, 'Invalid Node member')
                with tf.extractfile(m) as src, (root / node).open('xb') as dst:
                    shutil.copyfileobj(src,dst)
                break
    require((root / node).is_file(), 'Missing Node binary')
    for rel in libpaths:
        src = Path('/',rel).resolve(strict=True)
        meta = src.stat()
        require(src.is_relative_to('/usr/lib') and src.is_file() and meta.st_uid == 0
                and not meta.st_mode & 0o022, 'Unexpected system library')
        shutil.copyfile(src,root / rel)
    try:
        for rel in (*files, *dirs, ''):
            (root / rel).chmod(0o555)
        sums = inventory(root)
        payload = {'runtime': str(target), 'version': version, 'archiveSha256': archive_sha,
                   'files': sums, 'directories': sorted(dirs)}
        data = (json.dumps(payload,sort_keys=True,indent=2)+'\n').encode()
        if target.exists() or target.is_symlink():
            require(inventory(target) == sums and not manifest.is_symlink()
                    and manifest.read_bytes() == data, 'Installed runtime differs; review before replacing')
            probe(target)
        else:
            require(not manifest.exists() and not manifest.is_symlink(), 'Manifest already exists')
            probe(root)
            (stage/'manifest').write_bytes(data)
            (stage/'manifest').chmod(0o400)
            root.chmod(0o755)
            root.rename(target)
            target.chmod(0o555)
            (stage/'manifest').rename(manifest)
    finally:
        if root.exists():
            for d in ('', *dirs):
                (root/d).chmod(0o700)
print(json.dumps({'runtime':str(target),'manifest':str(manifest),
    'manifestSha256':digest(manifest),'files':len(files),'executionAuthorized':False}))
PY
