---
title: "Backend Worker OOM Diagnosis from 502 + WebSocket Drop"
aliases: [worker-oom-symptom, recommendations-502, ml-model-oom, ws-drop-oom, sentence-transformers-memory]
tags: [backend, debugging, infrastructure, memory, websocket, ml]
sources:
  - "daily/2026-06-03.md"
created: 2026-06-03
updated: 2026-06-03
---

# Backend Worker OOM Diagnosis from 502 + WebSocket Drop

When a single authenticated heavy endpoint returns 502 **and** simultaneously-connected WebSocket clients drop, the most likely cause is that the backend worker handling the request was killed by the OOM-killer mid-execution. The WebSocket drop is the diagnostic giveaway: in-flight WS connections live inside the same worker process as the HTTP handler, so when the kernel kills the worker for exceeding its memory limit, every WS connection on that worker dies with it. A 502 alone could be many things; a 502 paired with a WS disconnect at the same instant narrows it to "the worker process is gone."

## Key Points

- Symptom signature: 502 on a specific heavy endpoint (e.g., `/recommendations`) **at the same moment** WebSocket clients receive abnormal closures — diagnostic for worker-level termination
- Common cause on Trajectory: heavy ML model load on first request — `/recommendations` lazy-loads `intfloat/multilingual-e5-small` plus `sentence-transformers` + `torch`, which can easily exceed a 1 GB container `mem_limit`
- Confirmation commands on the host: `dmesg | grep -i oom`, `docker logs backend --tail 120 | grep -iE "kill|oom|memory"`, `free -m`, `df -h /`
- If OOM is confirmed and the VM has RAM headroom, the fix is to raise the container's `mem_limit` (e.g., 1g → 2g in `docker-compose.yml`); if not, lazy-load is not enough — the heavy dependency has to move to an opt-in service
- Lazy-loading ML models defers the cost but does not eliminate it — the first user to hit the endpoint pays the full memory spike, and if that spike exceeds the limit they get a 502 plus collateral damage to every other request in flight

## Details

The 502 + WS-drop pattern is specific to deployments where HTTP and WebSocket traffic share a worker pool. In FastAPI/Uvicorn under Docker, a Uvicorn worker process holds both the HTTP request handler stack and the open WebSocket connections it has accepted. The kernel OOM-killer operates on the cgroup that Docker creates per container — when the worker's resident set size exceeds the cgroup's memory limit, the kernel sends SIGKILL to the worker. Uvicorn supervises and restarts a fresh worker, but the in-flight request and every WS connection on the dead worker are gone. The client sees a 502 from the front proxy (which couldn't get a response) and the WS clients see an abnormal disconnect. The two events are correlated in time because they share a root cause.

The Trajectory `/recommendations` endpoint exhibits this because it lazily imports and instantiates `intfloat/multilingual-e5-small` via `sentence-transformers` on the first request. That stack pulls in PyTorch and the model weights (a few hundred MB), and the peak allocation during model load can briefly double depending on safetensors loading patterns. Against a `mem_limit: 1g` container, the headroom is thin enough that one request can push the worker over the limit. Lazy-loading was supposed to keep the cold path cheap — and it does for endpoints that don't touch the model — but the endpoint that *does* load it pays the cost in one shot, with no streaming or chunking to spread it out.

Diagnosis on the host is straightforward once you suspect OOM. `dmesg | grep -i oom` shows kernel OOM-killer events with the PID and process name it killed. `docker logs backend --tail 120` typically shows the worker dying and a fresh one starting (Uvicorn logs the restart). `free -m` and `df -h /` rule out global memory pressure or disk exhaustion as alternative causes. If all three signals point to OOM on the backend container specifically, the fix is mechanical: raise `mem_limit` in `docker-compose.yml` to give the worker enough headroom for the model, commit, and redeploy. If the host doesn't have spare RAM, the architectural fix is what the [[concepts/recsys-optional-service-hotfix]] does — move the heavy ML dependency into a separate service that doesn't share the API container's memory budget.

## Related Concepts

- [[concepts/recsys-optional-service-hotfix]] — The recsys service was extracted into its own container partly to keep heavy ML dependencies out of the main backend's memory budget; the OOM diagnosed here is on a *different* code path (`/recommendations` in the main backend still loads its own model)
- [[concepts/deployment-env-propagation]] — Same family of "request fails with a generic 500/502, root cause is environmental" pattern; both demand server-side log inspection rather than guessing from the client-visible error
- [[concepts/vscode-remote-ssh-oom-symptom]] — Same kernel mechanism (OOM-killer on a resource-starved VM) producing a different client-visible symptom (extension host repeated termination); both point at the same underlying VM-level memory pressure when they coincide

## Sources

- [[daily/2026-06-03.md]] — Session (07:00): User reported 502 specifically on `/recommendations` plus WebSocket chat drops on `wss://x-trajectory.ru/api/ws/chat`; diagnosed as backend worker OOM-killed mid-request because `/recommendations` lazy-loads `intfloat/multilingual-e5-small` (sentence-transformers + torch) which is heavy against the container's 1 GB `mem_limit`; confirmation steps recommended (`dmesg | grep -i oom`, `docker logs backend`, `free -m`); fix path if RAM available: bump `backend mem_limit` 1g→2g
