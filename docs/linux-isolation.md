# Linux isolation smoke test

This opt-in check runs a fixed Python diagnostic twice. It accepts no arguments, reads no benchmark bundles and never runs a task, starts a model or connects to an external service. Run it as an ordinary user on a trusted Linux installation with a merged `/usr`, system Python 3, unprivileged user namespaces and a non-setuid Bubblewrap with `--disable-userns` support. Use LF line endings for the script.

From the repository root on Linux, run

```sh
/bin/sh scripts/probe-linux-isolation.sh
```

On Windows with an existing Ubuntu WSL2 distribution, run

```powershell
wsl.exe -d Ubuntu --exec /bin/sh scripts/probe-linux-isolation.sh
```

Exit 0 requires both repetitions to pass. Treat any other exit, absent JSON, or a failed check as unavailable evidence. The script rejects additional arguments with exit 2. It requires no elevated privileges. If the kernel or local policy blocks namespace creation, leave the runner disabled.

## What the checks establish

The launcher clears its environment, sets a synthetic environment marker and creates a temporary canary under Linux `/tmp`. Both controls must be observable outside the sandbox and absent inside. Each repetition must see a fresh temporary mount, write its own marker, and report all of the following.

- The user, mount, PID, IPC, UTS and network namespace identifiers differ from the launcher's.
- Only loopback is visible and the IPv4 route table has no entries.
- The usual home, Windows drive mount, run directory and WSL interop paths are absent. The system `/usr` mount is read-only.
- The process has a nonzero effective user ID, zero effective capabilities and the no-new-privileges flag.

The parent removes the canary on normal exit. No inbound or outbound connection attempts are required.

## Evidence boundary

The JSON always reports `executionAuthorized: false`. A pass covers this specific trusted process under the current kernel. The diagnostic shares the kernel and the machine's system files under `/usr`. It cannot certify that the filesystem is credential-free, that all host communication channels are blocked, or that arbitrary code is contained. The path checks alone do not establish WSL interop isolation.

Keep candidate execution disabled until a separate reviewed adapter supplies sanitized, digest-bound runtimes, independent candidate and verifier environments, resource limits, evidence for all permitted communication channels, a grader outside the candidate's reach, verified cleanup and the calibration and registry requirements in [the runner contract](runner.md). Never replace the fixed diagnostic with a candidate command.
