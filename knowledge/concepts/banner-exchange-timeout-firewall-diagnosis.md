---
title: "Banner Exchange Timeout = Security Group / Firewall Block"
aliases: [ssh-banner-timeout, gitlab-ip-allowlist, aeza-vps-ip-instability, banner-exchange-security-group, connection-timed-out-banner]
tags: [infrastructure, debugging, networking, deployment, git, gitlab]
sources:
  - "daily/2026-06-13.md"
created: 2026-06-13
updated: 2026-06-13
---

# Banner Exchange Timeout = Security Group / Firewall Block

`Connection timed out during banner exchange` on both SSH (:22) and HTTPS (:443) simultaneously signals a **network-level block** — most likely a security group or firewall IP allowlist — not an application-layer problem. This is the inverse of the "TCP connects but app is silent" pattern documented in [[concepts/server-app-layer-outage-diagnosis]]: in that pattern the server's kernel is healthy and the TCP handshake completes cleanly but the application process is dead or wedged; in this pattern the network itself is filtering traffic at or just above the TCP level. The practical distinction matters because the remediation paths are completely different.

## Key Points

- `Connection timed out during banner exchange` on both port 22 and port 443 = network filter, not application death — check security group / firewall IP allowlist first
- Diagnostic separator: a **real auth/key problem** produces a fast `Permission denied (publickey)` *after* the SSH banner is successfully exchanged; a **firewall block** never gets that far — it times out before or during banner exchange
- The symptom appears on *both* ports because security groups filter by source IP, not by protocol — if the IP is blocked, every port from that IP is blocked simultaneously
- **Aeza VPS egress IP is not stable** — the dev server's outbound IP changed at least twice in a single session (193.233.232.246 → 193.233.161.103 → 78.153.130.201); when a push to Yandex Cloud GitLab starts hanging, check whether the current egress IP is still in the GitLab security group allowlist before investigating anything else
- Recovery: ssh to the GitLab host's cloud console (Yandex Cloud), open the security group, add the new dev box egress IP on ports 22 and 443; once the handshake succeeds immediately, confirm with a test `ssh git@<gitlab-host>` before retrying the push

## Details

The Yandex Cloud VPC security group for the self-hosted GitLab instance is configured to allow SSH and HTTPS only from a specific allowlist of IP addresses. This is the security posture that prevents arbitrary hosts from accessing the instance. The downside is that when the developer's egress IP changes — as it does on Aeza VPS without a reserved static IP — the new IP is not in the allowlist, and the security group silently drops packets from it. The SSH client tries to exchange the protocol banner after the TCP connection is nominally "established" (or appears to be from the client's perspective), but the data packets hit the security group filter and are dropped. After the client's timeout threshold is reached, it reports `Connection timed out during banner exchange`.

The critical disambiguation from app-layer failure ([[concepts/server-app-layer-outage-diagnosis]]): when the application process on the server is dead (OOM-killed sshd, disk-full preventing fork), the TCP handshake *does* complete because the kernel is alive and answering SYN — but then the connection sits silent indefinitely because no userspace process sends the banner. In the firewall case, the connection may not fully establish at the application level, and the timeout is faster and more consistent across ports. Both cases can present as "push hangs" in Git's output, making them look identical from the IDE. The two-ports-simultaneously signal is the fastest differentiator: an app-layer death is likely to affect the specific application port (sshd may be dead while nginx is still up or vice versa); a security group block affects all ports from the blocked IP equally.

A real authentication failure looks nothing like either of these. When the SSH key is wrong, revoked, or the authorized_keys file doesn't contain the public key, sshd does complete the banner exchange and then actively rejects the connection with `Permission denied (publickey)`. This response is fast (typically under 2 seconds), not a timeout, and it arrives *after* the banner exchange succeeded. If you see `Permission denied (publickey)`, the network is fine and the security group is not the issue — look at key configuration instead.

On 2026-06-13, the Aeza VPS egress IP changed mid-session (not mid-push, but between the first push that worked and the retry that hung). The IP was confirmed to have changed by checking `curl -s ifconfig.me` from the dev box — it no longer matched the address in the GitLab security group. After the user added the new IP (78.153.130.201) to the security group, the SSH handshake succeeded within milliseconds, and the push completed normally. The practical lesson is to check the current egress IP before spending time on SSH key debugging or server-side diagnostics when a push that was working starts timing out.

To reduce recurrence, the options are: (1) add a CIDR range for the Aeza provider's address block to the security group, accepting slightly looser access; (2) assign a static IP to the Aeza VPS (available as an option in Aeza's control panel at additional cost); (3) use the Yandex Cloud console's "bastion" feature to avoid exposing SSH at all; (4) maintain a quick diagnostic script that checks the current egress IP against the security group allowlist.

## Related Concepts

- [[concepts/server-app-layer-outage-diagnosis]] — The complementary pattern where TCP connects cleanly but the *application process* is dead (OOM, disk full, stopped VM) rather than the network blocking traffic; both produce a hanging `git push` from the IDE but require completely different remediation
- [[concepts/remote-divergence-merge-resolution]] — The dual-remote operational rule that applies once a stuck push is killed; do not force-push, do not retry aggressively — kill the stuck push, push to the reachable remote, retry the blocked one once the firewall is fixed
- [[concepts/gitlab-push-firewall-allowlist]] — The memory entry that already documents the basic pattern; this article is the detailed reference with diagnostic disambiguation

## Sources

- [[daily/2026-06-13.md]] — Session (23:06): `git push gitlab main` failed with `Connection timed out during banner exchange` on both port 22 and port 443; diagnosed as Aeza VPS egress IP changing from 193.233.232.246 to (eventually) 78.153.130.201, falling out of the Yandex Cloud GitLab security group allowlist; confirmed by noting that both ports timed out simultaneously (not app-level) and fast `Permission denied` would indicate a key problem instead; user added 78.153.130.201 to the allowlist and SSH handshake succeeded immediately; the Aeza VPS IP changed at least twice in the same session
