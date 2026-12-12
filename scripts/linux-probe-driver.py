"""Offline diagnostic for reviewed historical code only. No production runs.

The parent is a trusted verifier. It sends one bounded inventory then exchanges
JSON lines with the isolated driver. No verifier source is sent into the child.
"""
import base64
import hashlib
import json
import os
from pathlib import Path
import pwd
import resource
import stat
import subprocess
import sys

NODE_SHA = "2f822d544601dfff107f57d945b649d15c5bf6302595735a6bd9cdc7ee9669bd"
ARCHIVE_SHA = "cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8"
FILES = {"driver.cjs", "lib/application/outbound-message-queue.ts", "lib/twilio.ts"}
LIBS = {"lib64/ld-linux-x86-64.so.2"} | {
    "lib/x86_64-linux-gnu/" + name for name in (
        "libdl.so.2", "libstdc++.so.6", "libm.so.6", "libgcc_s.so.1",
        "libpthread.so.0", "libc.so.6"
    )
}
NAMESPACES = ["user", "mnt", "pid", "ipc", "uts", "net"]


def require(ok):
    if not ok:
        raise ValueError("Rejected diagnostic setup")


def digest(path):
    with path.open("rb") as src:
        return hashlib.file_digest(src, "sha256").hexdigest()


def runtime():
    uid = os.getuid()
    require(uid == os.geteuid() != 0)
    root = Path(pwd.getpwuid(uid).pw_dir) / ".local/share/owb-runtime/node-v22.23.5"
    require(root.resolve() == root)
    require(root.parent.stat().st_uid == uid and not root.parent.stat().st_mode & 0o022)
    manifest = Path(str(root) + ".json")
    require(manifest.is_file() and not manifest.is_symlink() and manifest.stat().st_size < 8192)
    data = json.loads(manifest.read_bytes())
    require(data["runtime"] == str(root) and data["version"] == "v22.23.5")
    require(data["archiveSha256"] == ARCHIVE_SHA)
    require(set(data["files"]) == LIBS | {"usr/bin/node"})
    # Only these subtrees are mounted. Check every entry, including directories.
    dirs = {"lib", "lib/x86_64-linux-gnu", "lib64", "usr", "usr/bin"}
    paths = {str(x.relative_to(root)) for d in ("lib", "lib64", "usr")
             for x in (root / d).rglob("*")}
    require(paths | {"lib", "lib64", "usr"} == dirs | set(data["files"]))
    for rel in ["", *dirs, *data["files"]]:
        entry = root / rel
        meta = entry.lstat()
        require(meta.st_uid == uid and stat.S_IMODE(meta.st_mode) == 0o555)
        if rel in data["files"]:
            require(stat.S_ISREG(meta.st_mode) and meta.st_nlink == 1)
            expected = NODE_SHA
            if rel in LIBS:
                system = Path("/", rel).resolve(strict=True)
                require(system.is_relative_to("/usr/lib") and system.stat().st_uid == 0
                        and not system.stat().st_mode & 0o022 and system.is_file())
                expected = digest(system)
            require(expected == data["files"][rel] == digest(entry))
        else:
            require(stat.S_ISDIR(meta.st_mode))
    return root


def limit_resources():
    for name, n in (
        ("CPU", 12), ("CORE", 0), ("FSIZE", 4 << 20), ("NOFILE", 96),
        ("AS", 4 << 30), ("NPROC", 128)
    ):
        key = getattr(resource, "RLIMIT_" + name)
        _, hard = resource.getrlimit(key)
        amount = n if hard == resource.RLIM_INFINITY else min(hard, n)
        resource.setrlimit(key, (amount, amount))


def main():
    require(len(sys.argv) == 1)
    os.chdir("/")
    os.environ.clear()
    os.umask(0o077)
    raw = sys.stdin.buffer.readline(5 << 20)
    require(raw.endswith(b"\n"))
    payload = json.loads(raw)
    require(isinstance(payload, dict) and set(payload) == FILES)
    root = runtime()
    launcher = Path("/usr/bin/bwrap")
    info = launcher.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and
            not info.st_mode & (stat.S_ISUID | stat.S_ISGID | 0o022))
    before = {n: os.readlink("/proc/self/ns/" + n) for n in NAMESPACES}
    # Run checks before loading the driver. A reaper owns PID 1 in the new PID
    # namespace. The diagnostic does not confer a production isolation verdict.
    prelude = "const before=" + json.dumps(before) + r""";
const fs = require("node:fs");
const check = x => { if (!x) process.exit(77); };
for (const [key, id] of Object.entries(before))
  check(fs.readlinkSync("/proc/self/ns/" + key) !== id);
const status = fs.readFileSync("/proc/self/status","utf8");
check(/^CapEff:\s*0+$/m.test(status) && /^NoNewPrivs:\s*1$/m.test(status));
check(process.getuid() !== 0 && process.version === "v22.23.5");
check(Object.keys(process.env).every(k => k === "PWD"));
for (const p of ["/mnt", "/home", "/run", "/etc", "/root", "/init", "/bin/sh"])
  check(!fs.existsSync(p));
check(fs.readFileSync("/proc/net/route","utf8").trim().split("\n").length === 1);
check(fs.readdirSync("/tmp").length === 0);
check(fs.readFileSync("/proc/net/dev","utf8").trim().split("\n").slice(2)
  .every(line=>line.trim().startsWith("lo:")));
process.stdout.write('{"ready":"trusted-diagnostic-v1"}\n');
require("/work/driver.cjs");
"""
    args = [
        str(launcher), "--unshare-all", "--unshare-user", "--disable-userns",
        "--die-with-parent", "--new-session", "--cap-drop", "ALL", "--clearenv",
        "--hostname", "owb", "--proc", "/proc", "--dev", "/dev",
        "--size", str(8 << 20), "--tmpfs", "/tmp",
    ]
    for name in ["lib", "lib64", "usr"]:
        args.extend(["--ro-bind", str(root / name), "/" + name])
    fds = []
    try:
        for name in sorted(FILES):
            entry = payload[name]
            require(isinstance(entry, dict) and set(entry) == {"data", "sha256"})
            content = base64.b64decode(entry["data"], validate=True)
            require(0 < len(content) <= 1 << 20)
            require(hashlib.sha256(content).hexdigest() == entry["sha256"])
            fd = os.memfd_create("owb-reference")
            fds.append(fd)
            require(os.write(fd, content) == len(content))
            os.lseek(fd, 0, os.SEEK_SET)
            args.extend(["--perms", "0444", "--ro-bind-data", str(fd), "/work/" + name])
        args.extend(["--remount-ro", "/", "--chdir", "/work", "/usr/bin/node",
                     "--max-old-space-size=192", "--disable-wasm-trap-handler", "--no-warnings", "-e", prelude])
        # There is no mount of the project, WSL distro, or Windows filesystem.
        # The driver inherits only a pipe pair. Its diagnostic output is private.
        completed = subprocess.run(
            args, pass_fds=fds, env={}, preexec_fn=limit_resources,
            stderr=subprocess.DEVNULL, timeout=35
        )
        require(completed.returncode == 0)
    finally:
        for fd in fds:
            os.close(fd)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError):
        print("Offline diagnostic failed", file=sys.stderr)
        sys.exit(1)
