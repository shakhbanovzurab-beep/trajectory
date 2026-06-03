---
title: "GitHub/GitLab Mirror Divergence — Merge-Not-Force-Push Resolution"
aliases: [remote-divergence, github-gitlab-mirror-conflict, merge-not-force-push, gitlab-web-ui-commit, dual-remote-resolution]
tags: [git, deployment, workflow, ci, infrastructure]
sources:
  - "daily/2026-06-03.md"
created: 2026-06-03
updated: 2026-06-03
---

# GitHub/GitLab Mirror Divergence — Merge-Not-Force-Push Resolution

Trajectory's `main` is mirrored to two private remotes (`origin` on GitHub, `gitlab` on GitLab Yandex Cloud). When a commit lands on one remote that the other doesn't have — for example, an out-of-band edit through GitLab's web UI — the two histories diverge and a naive `git push` to the lagging remote is rejected as non-fast-forward. CLAUDE.md's git workflow rule is explicit: **never force-push to resolve this**. The correct resolution is a regular merge commit that unifies the two histories, followed by a normal (non-force) push to both remotes.

## Key Points

- Trajectory's `main` is mirrored on two remotes; any commit that lands on only one remote causes divergence the next time the local branch tries to push
- The 2026-06-03 incident: a `recsys/.env` placeholder was committed via the GitLab web UI as commit `e2e11d8` ("Update 2 files"), while local edits on the same files existed unpushed on the dev host
- Resolution: `git pull gitlab main` (which produces a merge commit), then `git push origin main` and `git push gitlab main` — both as fast-forwards
- The resulting merge commit on 2026-06-03 was `9562f04`; this is acceptable noise — merge commits are explicitly preferred over force-pushes in CLAUDE.md
- Force-push would have erased the GitLab web-UI commit on GitHub or vice versa, depending on direction — and on `main` specifically would also violate the rule against force-pushing to main

## Details

The dual-remote setup means that any actor with write access to either remote can land a commit that the other remote doesn't see until the next sync. Common sources of out-of-band commits: GitLab's web editor, GitHub's web editor, a CI job committing back to the repo, or a teammate pushing from a different clone that tracks only one remote. Each of these creates a divergence where the two remotes are no longer ancestors of a common HEAD on the dev machine.

The instinct under deployment pressure is to force-push the dev branch over the diverged remote — it resolves the conflict in one command and gets the deploy unblocked. CLAUDE.md rejects this for several reasons. First, force-pushing `main` is explicitly prohibited because it destroys history that CI and other clones already depend on. Second, force-pushing one remote silently throws away whatever the other actor's commit contained — in the 2026-06-03 case the GitLab web-UI commit held an empty `recsys/.env` placeholder that, while not the right fix, was at least an intentional change worth incorporating into the merge story rather than erasing. Third, after a force-push the two remotes will diverge again the next time anyone tries to push from a clone that had the old history. The merge resolution avoids all three problems: it preserves both sides' work as parents of a single merge commit, leaves a clear audit trail for "why is this commit here," and brings both remotes back to identical histories.

The mechanical recipe is just `git pull <remote-with-divergence> <branch>` followed by `git push <other-remote> <branch>`. The pull produces a merge commit (assuming non-fast-forward), and the subsequent push is a fast-forward because the merge commit has the diverged commit as a parent. On Trajectory specifically: `git pull gitlab main` then `git push origin main` then `git push gitlab main`. If a pull requires conflict resolution (the same file edited on both sides), resolve normally and complete the merge — the merge commit message can document why the divergence existed.

## Related Concepts

- [[concepts/recsys-optional-service-hotfix]] — The 2026-06-03 incident where this divergence happened; the GitLab web-UI commit `e2e11d8` was an attempted fix during the recsys deploy outage
- [[concepts/deployment-env-propagation]] — Same family: deployment incidents where multiple actors try to fix the same problem through different paths and create inconsistent state across systems
- [[concepts/docker-compose-env-file-compat]] — The underlying outage that motivated the out-of-band commit; once resolved at the YAML level, the dual-remote story was the cleanup

## Sources

- [[daily/2026-06-03.md]] — Session (07:00): GitLab web UI commit `e2e11d8` ("Update 2 files") pushed `recsys/.env` placeholder out of band during the prod outage; resolution was a regular merge commit (`9562f04`) per CLAUDE.md, both remotes fast-forwarded cleanly after the pull; force-push explicitly avoided
