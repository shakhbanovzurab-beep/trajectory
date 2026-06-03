---
title: "VS Code Remote-SSH Extension Host Repeated Termination = VM OOM"
aliases: [vscode-remote-ssh-crash, extension-host-terminated, vscode-server-oom, remote-ssh-3-times-5-minutes]
tags: [debugging, infrastructure, memory, tooling, vscode]
sources:
  - "daily/2026-06-03.md"
created: 2026-06-03
updated: 2026-06-03
---

# VS Code Remote-SSH Extension Host Repeated Termination = VM OOM

The VS Code Remote-SSH error "Удалённый хост-процесс расширений неожиданно завершил работу 3 раза за последние 5 минут" (the remote extension host process exited unexpectedly 3 times in the last 5 minutes) is, on a resource-constrained VM, almost always a symptom of the kernel OOM-killer terminating the `vscode-server` Node process. The error message points at the extension host, which sounds like a VS Code bug — but the underlying mechanism is that the VM ran out of memory and the kernel killed whichever process was most expendable, which on these VMs is frequently the `vscode-server` running under the SSH user.

## Key Points

- The "extension host terminated N times" banner on Remote-SSH usually means `vscode-server` itself was killed by the kernel OOM-killer, not that an extension crashed
- Confirm on the host: `dmesg | grep -i oom`, `journalctl -k --since "10 min ago" | grep -i oom`, or look in container/system logs for `Killed process ... node`
- Workarounds when the VM is too small to host `vscode-server` reliably: switch to plain `ssh` for the session, run one-shot commands via `ssh '<cmd>'`, or use Yandex Cloud's Serial Console / Reboot to recover the box
- The root fix is the same as for any OOM on a constrained VM: free memory (kill heavy containers, stop unused services) or upgrade the VM size; tightening `vscode-server` itself helps marginally but doesn't change the underlying constraint
- This symptom often coincides with other OOM-driven failures on the same VM — e.g., backend worker 502s — because they share the host's memory budget; see [[concepts/backend-worker-oom-diagnosis]] for the API-side analog

## Details

VS Code's Remote-SSH extension installs a `vscode-server` Node.js process on the remote host that runs all language servers, file watchers, search, and TypeScript/Python/etc. extensions. On a fresh open of even a medium repo, this process can easily allocate 500 MB to 1 GB+, especially when the workspace has many files or active language servers. On a VM that is already running the full Trajectory docker stack with multiple containers competing for memory, that extra GB pushes the host over its limit and the kernel OOM-killer fires. The killer picks a process by OOM score (a heuristic favoring large, recently-started processes), and `vscode-server` is a very attractive target: large RSS, no special protection, easy to restart from the client side. The client side sees its server connection drop, automatically reconnects, the new server starts, soon hits the same limit, and is killed again — producing the "3 times in 5 minutes" banner.

The misleading part of the error message is that it names the *extension host* as the failing component. In VS Code's process model, the extension host is a child of `vscode-server`; when the parent is killed by SIGKILL all its children go with it, and the client reports the most user-visible victim. So the actual fault tree is: VM OOM → kernel kills `vscode-server` → extension host dies as collateral → client surfaces "extension host terminated." Looking *only* at extension logs is unproductive; the diagnostic signal is on the host (`dmesg`, system logs) not in the editor.

The short-term workaround when this happens during a production incident is to abandon Remote-SSH for the duration and use plain SSH. `ssh user@host` works as long as `sshd` itself isn't being killed, and one-shot `ssh user@host '<command>'` is the most memory-efficient option because no interactive shell or editor server stays resident. If even plain SSH is unreachable (the box is so OOM-thrashed that `sshd` can't accept new connections), Yandex Cloud's Serial Console or the cloud panel's Reboot button is the recovery path. The medium-term fix is to either reduce memory pressure on the VM (the recsys hotfix on 2026-06-03 was partly about this — keeping a heavy ML container from running at all by default) or raise the VM size.

## Related Concepts

- [[concepts/backend-worker-oom-diagnosis]] — The other symptom of the same root cause (VM-level memory pressure); 502s + WebSocket drops on the backend and Remote-SSH crashes on the dev workflow can both be the same incident manifesting in two places
- [[concepts/recsys-optional-service-hotfix]] — The 2026-06-03 outage that motivated diagnosing both this symptom and the API-side OOM; the structural fix (keep recsys off by default) reduces baseline memory pressure on the shared VM

## Sources

- [[daily/2026-06-03.md]] — Session (07:00): User reported VS Code Remote-SSH error "Удалённый хост-процесс расширений неожиданно завершил работу 3 раза за последние 5 минут" during the recsys deploy incident; diagnosed as vscode-server OOM-killed on the resource-starved VM; workarounds offered (plain ssh, one-shot `ssh '<cmd>'`, Yandex Cloud Serial Console / Reboot)
