# Offline Node runtime

To prepare the local runtime on WSL2, use the repository root and run

```powershell
wsl.exe -d Ubuntu --exec /bin/sh scripts/prepare-node-runtime.sh
```

On Linux, run `/bin/sh scripts/prepare-node-runtime.sh`. Use an ordinary user on x86-64 Ubuntu with Python 3.11 or newer, curl, non-setuid Bubblewrap with user namespaces and the standard Ubuntu glibc and libstdc++ layout. No system package installation or global changes are made. This is a trusted provisioning step. The first run downloads a file from nodejs.org. Repeated runs reuse the verified archive offline.

## What it installs

The script checks the Linux x64 archive against the SHA-256 in the [official Node 22.23.5 release](https://nodejs.org/en/blog/release/v22.23.5). It extracts only the regular Node binary. Seven runtime files come from the local root-owned, non-group-writable, non-world-writable Ubuntu libraries, including the dynamic loader. The app tree, credentials, host configuration, npm, shell and package manager are excluded. The runtime contains empty mountpoints for `/app`, `/workspace`, `/dev`, `/proc` and `/tmp`.

The directory `~/.local/share/owb-runtime/node-v22.23.5` is the filesystem root. Its sibling `node-v22.23.5.json` records the absolute root, archive checksum, version, directory list and SHA-256 of each file. Neither the archive nor the manifest belongs inside the mounted root. Each run verifies the full inventory, hashes, ownership, file types and 0555 modes, then launches a fixed Bubblewrap diagnostic. It tests TypeScript stripping through `node:module`, checks the no-new-privileges flag, rejects visible host directories and requires a write to the runtime to fail with EROFS. The script rejects arguments. It accepts no user-supplied command or candidate.

## Binding and trust

A trusted controller must pin the SHA-256 of the exact manifest bytes independently, recheck file contents and the entire inventory, and bind the root read-only before launching `/usr/bin/node`. The printed digest differs across home paths and library versions. A changed library or unexpected file requires review. Preparation refuses to replace an existing mismatched installation. A writable local owner can still change files outside the isolated process. Use a separate controlled immutable store for higher-assurance runs.

The diagnostic returns `executionAuthorized: false`. The bundled interpreter alone cannot establish grader separation, resource enforcement, safe execution of untrusted code, scoring accuracy or historical calibration. Follow the [runner requirements](runner.md) before enabling any evaluation. A different version or distribution requires rechecking the release checksum, dynamic dependencies, isolation checks and manifest pin.
