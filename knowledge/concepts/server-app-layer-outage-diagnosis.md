---
title: "TCP-Handshake-But-No-Banner = App-Layer Outage Diagnosis"
aliases: [tcp-connects-no-response, gitlab-yandex-outage-pattern, ssh-banner-missing, app-vs-network-outage, server-hung-vs-network-broken]
tags: [infrastructure, debugging, networking, deployment, git, gitlab]
sources:
  - "daily/2026-06-13.md"
created: 2026-06-13
updated: 2026-06-13
---

# TCP-Handshake-But-No-Banner = App-Layer Outage Diagnosis

When a remote server's TCP ports complete the three-way handshake (`telnet`, `nc -zv`, or browser DevTools all show "connected") but the application sitting on those ports never sends its protocol banner or HTTP response, the failure is almost certainly **application-layer**, not network-layer. SSH should send a version banner (`SSH-2.0-...`) within ~1s of TCP connect; HTTPS should complete the TLS handshake within a couple of seconds. When `:22` and `:443` both connect at the TCP level but neither responds at the protocol level, the kernel is healthy and the route is good — the application process is wedged (OOM, disk full, crashed, deadlocked) or the VM is stopped at the hypervisor level with the network stack still half-alive. A real auth or config issue produces a *fast* `Permission denied` or HTTP error *after* a successful protocol handshake, not silence.

## Key Points

- Signature: `nc -vz host 22` succeeds (TCP connect OK), but `ssh host` hangs without a banner; `nc -vz host 443` succeeds, but `curl -v https://host` stalls during TLS — both ports up at the network layer, both apps silent at the protocol layer
- This rules out: firewall blocks (would refuse the connection), DNS issues (would never resolve), routing problems (TCP wouldn't connect), client-side auth misconfig (would produce a *fast* `Permission denied` after a banner)
- This points at: VM stopped/paused at hypervisor level with network stub still answering, OOM-killed `sshd`/`nginx`/`gitlab` processes, disk-full preventing logging/forking, kernel deadlock — all situations where the kernel still ACKs SYN but no userspace process can respond
- On a self-hosted Yandex Cloud GitLab instance, the diagnostic next-steps the *user* runs are: cloud console for instance status (RUNNING / STOPPED / ERROR), billing balance, then on-host `df -h`, `free -h`, `dmesg | grep -i oom`, `gitlab-ctl status` — nothing the dev workstation can do remotely will recover the box
- Operational rule: when one of two mirror remotes is unreachable with this signature, **do not** retry aggressively, **do not** force-push, **do not** attempt mirror reconfiguration — kill the stuck `git push`, report transparently to the user, leave the pending commit ready to retry once the remote is back

## Details

The diagnostic value of this pattern is that it instantly excludes the categories of failure the developer would otherwise spend the most time chasing. A "git push hung" symptom from the IDE point of view is ambiguous — it could be local SSH key issues, GitLab refusing the push, a `pre-receive` hook running long, network packet loss, or something more exotic. Probing the bare TCP ports first collapses the search space: if TCP connects but the protocol doesn't, the problem is not on the path between you and the server, and nothing local to your machine is going to fix it. The kernel on the server is still running (it accepted the SYN, completed the handshake, and is keeping the socket open), but the userspace process that was supposed to write the banner is either gone or wedged. The kernel does not know that this is a problem — to the network stack the connection looks fine, it just has no data to send.

On a managed VM like a Yandex Cloud `compute-vm` instance, this signature commonly maps to one of three causes. First, the instance is stopped or in an ERROR state at the cloud-control level but the cloud's network plumbing (security group, load balancer, virtual NIC) is still answering TCP — the cloud console is the only source of truth here. Second, the instance is RUNNING but a critical process was OOM-killed (often `gitlab`'s Unicorn/Puma workers, sometimes `sshd` itself if the box is severely starved) — `dmesg | grep -i oom` and `journalctl -k --since "10 min ago"` on the host confirm it. Third, the disk is full and the process can't fork or write its protocol response (often `/var/log` exhaustion on GitLab specifically, because pipeline logs accumulate). All three require *host-side* action — there is nothing useful the developer's machine can do remotely.

The operational corollary for Trajectory's dual-remote setup (`origin` = GitHub, `gitlab` = Yandex Cloud GitLab) is to treat this kind of remote outage as transient and structurally avoid making it worse. CLAUDE.md already codifies "если пуш в один из remote упал — сообщить пользователю и не пытаться форс-пушить" — this article explains *why* the rule exists in cases like this. Aggressively retrying a push to a wedged server typically just stacks up half-open connections; forcing the push or rewriting history makes the eventual reconciliation harder when the server comes back; and reconfiguring the mirror trades a transient outage for a permanent config-drift bug. The correct move is to kill the stuck `git push`, push to the reachable remote so CI/deploy on that side still fires, and queue the pending commit (`df26c4f` in the 2026-06-13 case) for a retry once the host is back. This is the same shape as the [[concepts/remote-divergence-merge-resolution]] rule: never force-push to recover dual-remote situations.

## Related Concepts

- [[concepts/remote-divergence-merge-resolution]] — Adjacent dual-remote operational rule (resolve divergence with a merge commit, never force-push); this article is the upstream "what to do when one remote is *unreachable*", that one is "what to do when both remotes are reachable but their histories disagree"
- [[concepts/backend-worker-oom-diagnosis]] — Same family of "server-side process killed by OOM produces a network-visible symptom" — there the symptom is 502 + WebSocket drop on `/recommendations`, here it is TCP-connects-but-no-banner on `:22`/`:443`; the root mechanism (kernel OOM-killer terminating a userspace process while the network stack stays half-alive) is identical
- [[concepts/vscode-remote-ssh-oom-symptom]] — Same OOM family from a different angle: there the user-visible symptom is "extension host terminated 3 times" inside VS Code, the underlying mechanism is `vscode-server` being OOM-killed on a constrained VM; together with this article and the worker-OOM article they cover three different client-visible symptoms of the same VM-level memory-pressure failure mode

## Sources

- [[daily/2026-06-13.md]] — Session (19:06): `git push gitlab main` hung after commit `df26c4f`; diagnosed by noting that TCP `:22` and `:443` both connected on the Yandex Cloud GitLab host but neither SSH banner nor HTTPS response came back, ruling out auth/config issues and pointing at application-layer death (OOM, disk full, stopped instance); the stuck `git push` was killed, the commit pushed to GitHub only, and the user advised to check Yandex Cloud console for instance status / billing / on-host `df -h`, `free -h`, `dmesg | grep -i oom`, `gitlab-ctl status`; no force-push or retry loops attempted per CLAUDE.md
