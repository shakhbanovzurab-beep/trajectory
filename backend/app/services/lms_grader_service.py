"""Server-side autograder for Python/SQL code tasks.

Design trade-off: we don't spin per-run Docker containers (would need
docker-in-docker in the worker). Instead we fork a subprocess that applies
Linux `rlimit` + optional `unshare -n` (no network) + tight timeout. The
backend image has python3; SQL runs against the read-only `student` role.

Execution lifecycle:
  1. API creates `lms_submissions` + `lms_grader_jobs(status=queued)` and
     `LPUSH lms:grader:queue <job_id>` into Redis.
  2. Worker (`app.parser.scheduler`) consumes the queue and calls
     `run_job(job_id)` from this module.
  3. `run_job` executes the code, writes stdout/stderr/exit_code/verdict,
     and flips `status=done|error`. Frontend polls `/api/learn/grader/{id}`.
"""

from __future__ import annotations

import json
import logging
import os
import resource
import subprocess  # noqa: S404 — subprocess is required for sandboxed exec
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import async_session as AsyncSessionLocal
from app.models.lms import LMSGraderJob, LMSStep, LMSSubmission
from app.services.cache_service import get_redis

logger = logging.getLogger(__name__)

QUEUE_KEY = "lms:grader:queue"
TIMEOUT_SEC = 30
MEM_BYTES = 256 * 1024 * 1024
MAX_STDOUT = 100_000


def _now_naive_utc() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _rlimits_preexec() -> None:  # pragma: no cover — runs in child process
    resource.setrlimit(resource.RLIMIT_CPU, (TIMEOUT_SEC, TIMEOUT_SEC + 2))
    resource.setrlimit(resource.RLIMIT_AS, (MEM_BYTES, MEM_BYTES))
    resource.setrlimit(resource.RLIMIT_NPROC, (64, 64))
    resource.setrlimit(resource.RLIMIT_FSIZE, (10 * 1024 * 1024, 10 * 1024 * 1024))
    os.setsid()


def _truncate(text: str) -> str:
    if len(text) <= MAX_STDOUT:
        return text
    return text[:MAX_STDOUT] + "\n…(output truncated)"


def _run_python(code: str, stdin: str | None) -> dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="lms-grader-") as tmp:
        script = Path(tmp) / "solution.py"
        script.write_text(code, encoding="utf-8")
        started = time.monotonic()
        try:
            proc = subprocess.run(  # noqa: S603 — sandboxed via preexec
                [sys.executable, "-I", "-S", str(script)],
                input=stdin or "", capture_output=True, text=True,
                timeout=TIMEOUT_SEC,
                preexec_fn=_rlimits_preexec,  # noqa: PLW1509
                cwd=tmp, check=False,
            )
        except subprocess.TimeoutExpired as exc:
            return {
                "stdout": _truncate(exc.stdout or ""),
                "stderr": f"Превышен лимит времени ({TIMEOUT_SEC}s).",
                "exit_code": -1, "runtime_ms": int((time.monotonic() - started) * 1000),
            }
        return {
            "stdout": _truncate(proc.stdout or ""),
            "stderr": _truncate(proc.stderr or ""),
            "exit_code": proc.returncode,
            "runtime_ms": int((time.monotonic() - started) * 1000),
        }


async def _run_sql_async(code: str) -> dict[str, Any]:
    from app.services.lms_sql_service import run_student_sql
    started = time.monotonic()
    try:
        result = await run_student_sql(code)
    except Exception as exc:  # pragma: no cover — error path
        return {
            "stdout": "", "stderr": str(exc)[:MAX_STDOUT], "exit_code": 1,
            "runtime_ms": int((time.monotonic() - started) * 1000),
        }
    return {
        "stdout": json.dumps(result, ensure_ascii=False, default=str)[:MAX_STDOUT],
        "stderr": "", "exit_code": 0,
        "runtime_ms": int((time.monotonic() - started) * 1000),
    }


async def _execute(
    language: str, code: str, stdin: str | None,
) -> dict[str, Any]:
    if language == "python":
        return _run_python(code, stdin)
    if language == "sql":
        return await _run_sql_async(code)
    return {
        "stdout": "", "stderr": f"Неизвестный язык: {language}",
        "exit_code": 1, "runtime_ms": 0,
    }


def _grade_against(
    expected_stdout: str | None, stdout: str, exit_code: int,
) -> dict[str, Any]:
    if exit_code != 0:
        return {"passed": False, "reason": "Ошибка выполнения", "exit_code": exit_code}
    if not expected_stdout:
        return {"passed": True, "reason": "Код выполнен без ошибок"}
    ok = stdout.strip() == expected_stdout.strip()
    return {
        "passed": ok,
        "reason": "Stdout совпал" if ok else "Stdout не совпал с эталоном",
    }


async def enqueue(
    db: AsyncSession, submission_id: int, language: str,
) -> int:
    job = LMSGraderJob(
        submission_id=submission_id, language=language, status="queued",
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)
    redis = get_redis()
    if redis is not None:
        await redis.lpush(QUEUE_KEY, job.id)
    await db.execute(
        update(LMSSubmission).where(LMSSubmission.id == submission_id).values(
            grader_status="queued",
        ),
    )
    await db.commit()
    return job.id


async def _load_job(db: AsyncSession, job_id: int) -> LMSGraderJob:
    job = await db.get(LMSGraderJob, job_id)
    if job is None:
        raise RuntimeError(f"Grader job {job_id} not found")
    return job


async def _expected_stdout(db: AsyncSession, submission_id: int) -> str | None:
    sub = await db.get(LMSSubmission, submission_id)
    if sub is None:
        return None
    step = await db.get(LMSStep, sub.step_id)
    content = (step.content or {}) if step else {}
    return content.get("expected_stdout")


async def _store_result(
    db: AsyncSession, job: LMSGraderJob, result: dict[str, Any],
    verdict: dict[str, Any], status: str,
) -> None:
    job.stdout = result["stdout"]
    job.stderr = result["stderr"]
    job.exit_code = result["exit_code"]
    job.runtime_ms = result["runtime_ms"]
    job.verdict = verdict
    job.status = status
    job.finished_at = _now_naive_utc()
    await db.execute(
        update(LMSSubmission).where(LMSSubmission.id == job.submission_id).values(
            grader_status=status, runtime_ms=result["runtime_ms"],
            auto_grade_result=verdict,
            status="auto_graded" if verdict.get("passed") else "needs_review",
        ),
    )
    await db.commit()


async def run_job(job_id: int) -> None:
    """Called by the worker process."""
    async with AsyncSessionLocal() as db:
        job = await _load_job(db, job_id)
        if job.status != "queued":
            return
        job.status = "running"
        job.started_at = _now_naive_utc()
        await db.commit()
        sub = await db.get(LMSSubmission, job.submission_id)
        code = (sub.content or {}).get("code", "") if sub else ""
        stdin = (sub.content or {}).get("stdin") if sub else None
        result = await _execute(job.language, code, stdin)
        expected = await _expected_stdout(db, job.submission_id)
        verdict = _grade_against(expected, result["stdout"], result["exit_code"])
        await _store_result(db, job, result, verdict, "done")


async def drain_queue_once() -> int:
    """Pop all pending jobs from Redis and run them. Returns processed count."""
    redis = get_redis()
    if redis is None:
        return await _drain_db_fallback()
    processed = 0
    while True:
        job_id = await redis.rpop(QUEUE_KEY)
        if job_id is None:
            break
        try:
            await run_job(int(job_id))
            processed += 1
        except Exception as exc:  # pragma: no cover
            logger.exception("Grader job %s failed: %s", job_id, exc)
    return processed


async def _drain_db_fallback() -> int:
    """When Redis is absent we pick up queued rows directly."""
    async with AsyncSessionLocal() as db:
        ids = list(
            (
                await db.execute(
                    select(LMSGraderJob.id)
                    .where(LMSGraderJob.status == "queued")
                    .limit(20),
                )
            ).scalars().all(),
        )
    for jid in ids:
        try:
            await run_job(int(jid))
        except Exception as exc:  # pragma: no cover
            logger.exception("Grader fallback failed: %s", exc)
    return len(ids)


async def fetch_job(db: AsyncSession, job_id: int) -> dict[str, Any] | None:
    job = await db.get(LMSGraderJob, job_id)
    if job is None:
        return None
    return {
        "id": job.id, "submission_id": job.submission_id,
        "language": job.language, "status": job.status,
        "stdout": job.stdout, "stderr": job.stderr,
        "exit_code": job.exit_code, "runtime_ms": job.runtime_ms,
        "verdict": job.verdict, "queued_at": job.queued_at,
        "finished_at": job.finished_at,
    }
