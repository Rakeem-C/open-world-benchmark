"""Launch a reviewed single-file CRM policy in a fresh offline namespace."""
import base64
import json
import os
from pathlib import Path
import runpy
import stat
import subprocess
import sys

# Reuse the exact pinned library inventory, hash checks and resource caps
# used by the reference diagnostic. Its __main__ handler never runs here.
shared = runpy.run_path(str(Path(__file__).with_name("linux-probe-driver.py")))
require = shared["require"]


def main():
    os.chdir("/")
    os.environ.clear()
    os.umask(0o077)
    require(len(sys.argv) == 1)
    # The parent waits for the prelude before sending any CRM information.
    frame = sys.stdin.buffer.readline(1500000)
    require(frame.endswith(b"\n"))
    source = base64.b64decode(frame.strip(), validate=True)
    require(0 < len(source) <= 1 << 20)
    root = shared["runtime"]()
    launcher = Path("/usr/bin/bwrap")
    info = launcher.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and
            not info.st_mode & (stat.S_ISUID | stat.S_ISGID | 0o022))
    namespaces = {k: os.readlink("/proc/self/ns/" + k) for k in shared["NAMESPACES"]}
    prelude = "const outer=" + json.dumps(namespaces) + r""";
const fs = require('node:fs');
function check(x){if(!x)process.exit(77)}
for(const [k,v] of Object.entries(outer))
  check(fs.readlinkSync('/proc/self/ns/'+k)!==v);
const status=fs.readFileSync('/proc/self/status','utf8');
check(/^CapEff:\s*0+$/m.test(status) && /^NoNewPrivs:\s*1$/m.test(status));
check(process.getuid()!==0 && process.version==='v22.23.5');
check(Object.keys(process.env).every(k=>k==='PWD'));
check(fs.readdirSync('/work').join()==='policy.mjs');
check(fs.readdirSync('/tmp').length===0);
for(const p of ['/mnt','/home','/run','/etc','/root','/init','/bin/sh'])
  check(!fs.existsSync(p));
check(fs.readFileSync('/proc/net/route','utf8').trim().split('\n').length===1);
check(fs.readFileSync('/proc/net/dev','utf8').trim().split('\n').slice(2)
  .every(line=>line.trim().startsWith('lo:')));
process.stdout.write('owb-offline-v1\n',()=>import('file:///work/policy.mjs'));
"""
    fd = os.memfd_create("owb-policy")
    try:
        require(os.write(fd, source) == len(source))
        os.lseek(fd, 0, os.SEEK_SET)
        cmd = [str(launcher), "--unshare-all", "--unshare-user", "--disable-userns",
               "--die-with-parent", "--new-session", "--cap-drop", "ALL", "--clearenv",
               "--hostname", "owb", "--proc", "/proc", "--dev", "/dev",
               "--size", str(8 << 20), "--tmpfs", "/tmp"]
        for name in ["lib", "lib64", "usr"]:
            cmd.extend(["--ro-bind", str(root / name), "/" + name])
        cmd.extend(["--perms", "0444", "--ro-bind-data", str(fd), "/work/policy.mjs",
                    "--remount-ro", "/", "--chdir", "/work", "/usr/bin/node",
                    "--max-old-space-size=192", "--disable-wasm-trap-handler",
                    "--no-warnings", "-e", prelude])
        # The outer process also enforces its configured per-attempt deadline.
        result = subprocess.run(cmd, pass_fds=(fd,), env={}, stderr=subprocess.DEVNULL,
                                preexec_fn=shared["limit_resources"], timeout=125)
        require(result.returncode == 0)
    finally:
        os.close(fd)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit(1)
