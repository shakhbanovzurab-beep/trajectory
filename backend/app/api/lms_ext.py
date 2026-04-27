"""HTTP surface for LMS extension modules: grader, git, peer-review,
plagiarism, versioning, media, review threads, analytics.

Each module gets a narrow prefix under `/learn` or `/learn/author`, so the
frontend just adds methods to `learnApi` / `learnAuthorApi`.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.lms import (
    LMSCourse, LMSCourseAuthor, LMSEnrollment, LMSStep, LMSSubmission,
)
from app.models.user import User
from app.schemas.lms_ext import (
    GraderSubmitIn, PeerReviewIn, ReviewCommentCreate, StepVersionCreate,
)
from app.services.auth_service import get_admin_user, get_current_user
from app.services.lms_analytics_service import course_flow
from app.services.lms_git_service import (
    ensure_repo, is_connected as git_is_connected, reset_repo, verify,
)
from app.services.lms_grader_service import enqueue as grader_enqueue
from app.services.lms_grader_service import fetch_job
from app.services.lms_media_service import (
    delete_media, list_course_media, upload_media,
)
from app.services.lms_peer_service import (
    distribute as peer_distribute,
    my_queue as peer_queue, submit_review as peer_submit,
)
from app.services.lms_plagiarism_service import list_flags, scan_submission
from app.services.lms_review_thread_service import (
    create_comment, list_comments, resolve_comment,
)
from app.services.lms_version_service import (
    archive_version, assign_version, create_version, list_versions,
    update_weight, version_metrics,
)

router = APIRouter(prefix="/learn", tags=["learn-ext"])


# ── Authorization helper (author/admin of the course) ─────────────────────


async def _assert_course_author(
    db: AsyncSession, user: User, course_id: int,
) -> None:
    if user.is_admin:
        return
    q = select(LMSCourseAuthor.id).where(
        LMSCourseAuthor.course_id == course_id,
        LMSCourseAuthor.user_id == user.id,
    )
    if not (await db.execute(q)).scalar_one_or_none():
        raise HTTPException(403, "Требуется роль автора курса")


async def _course_id_for_slug(db: AsyncSession, slug: str) -> int:
    q = select(LMSCourse.id).where(LMSCourse.slug == slug)
    row = (await db.execute(q)).scalar_one_or_none()
    if row is None:
        raise HTTPException(404, "Курс не найден")
    return int(row)


async def _user_enrollment(
    db: AsyncSession, user_id: str, step_id: int,
) -> LMSEnrollment:
    from app.models.lms import LMSLesson, LMSModule
    q = (
        select(LMSEnrollment)
        .join(LMSModule, LMSModule.course_id == LMSEnrollment.course_id)
        .join(LMSLesson, LMSLesson.module_id == LMSModule.id)
        .join(LMSStep, LMSStep.lesson_id == LMSLesson.id)
        .where(LMSStep.id == step_id, LMSEnrollment.user_id == user_id)
    )
    enrollment = (await db.execute(q)).scalar_one_or_none()
    if enrollment is None:
        raise HTTPException(403, "Нужно записаться на курс")
    return enrollment


# ── Grader ────────────────────────────────────────────────────────────────


@router.post("/steps/{step_id}/grade")
async def post_grade(
    step_id: int, payload: GraderSubmitIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    enrollment = await _user_enrollment(db, user.id, step_id)
    submission = LMSSubmission(
        enrollment_id=enrollment.id, step_id=step_id, user_id=user.id,
        status="pending", content={"code": payload.code, "stdin": payload.stdin},
        grader_status="queued",
    )
    db.add(submission)
    await db.commit()
    await db.refresh(submission)
    job_id = await grader_enqueue(db, submission.id, payload.language)
    return {"job_id": job_id, "submission_id": submission.id}


@router.get("/grader/{job_id}")
async def get_grader_job(
    job_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    job = await fetch_job(db, job_id)
    if job is None:
        raise HTTPException(404, "Задание не найдено")
    sub = await db.get(LMSSubmission, job["submission_id"])
    if sub is None or (sub.user_id != user.id and not user.is_admin):
        raise HTTPException(403, "Нет доступа")
    return job


# ── Git tasks ────────────────────────────────────────────────────────────


@router.get("/github/status")
async def get_github_status(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await git_is_connected(db, user.id)


@router.post("/steps/{step_id}/git/init")
async def post_git_init(
    step_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    enrollment = await _user_enrollment(db, user.id, step_id)
    return await ensure_repo(db, user.id, enrollment.id, step_id)


@router.post("/steps/{step_id}/git/verify")
async def post_git_verify(
    step_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    enrollment = await _user_enrollment(db, user.id, step_id)
    return await verify(db, user.id, enrollment.id, step_id)


@router.post("/steps/{step_id}/git/reset")
async def post_git_reset(
    step_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    enrollment = await _user_enrollment(db, user.id, step_id)
    await reset_repo(db, user.id, enrollment.id, step_id)
    return {"ok": True}


# ── Peer review ──────────────────────────────────────────────────────────


@router.post("/submissions/{submission_id}/peer/distribute")
async def post_distribute_peers(
    submission_id: int, reviewers: int = 3,
    user: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    ids = await peer_distribute(db, submission_id, reviewers_needed=reviewers)
    return {"assignment_ids": ids}


@router.get("/peer/queue")
async def get_peer_queue(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    return await peer_queue(db, user.id)


@router.post("/peer/{assignment_id}/review")
async def post_peer_review(
    assignment_id: int, payload: PeerReviewIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await peer_submit(
        db, assignment_id, user.id, payload.rubric_scores, payload.feedback,
    )


# ── Plagiarism ───────────────────────────────────────────────────────────


@router.post("/submissions/{submission_id}/plagiarism/scan")
async def post_plagiarism_scan(
    submission_id: int, language: str = "python",
    user: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    return await scan_submission(db, submission_id, language)


@router.get("/courses/{slug}/plagiarism")
async def get_course_plagiarism(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    course_id = await _course_id_for_slug(db, slug)
    await _assert_course_author(db, user, course_id)
    return await list_flags(db, course_id)


# ── Step versions + A/B ─────────────────────────────────────────────────


@router.get("/author/steps/{step_id}/versions")
async def list_step_versions(
    step_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    return await list_versions(db, step_id)


@router.post("/author/steps/{step_id}/versions")
async def create_step_version(
    step_id: int, payload: StepVersionCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await create_version(db, step_id, user.id, payload.model_dump())


@router.post("/author/versions/{version_id}/archive")
async def post_archive_version(
    version_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await archive_version(db, version_id)
    return {"ok": True}


@router.post("/author/versions/{version_id}/weight")
async def post_version_weight(
    version_id: int, weight: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await update_weight(db, version_id, weight)
    return {"ok": True}


@router.get("/author/steps/{step_id}/versions/metrics")
async def get_version_metrics(
    step_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    return await version_metrics(db, step_id)


@router.get("/steps/{step_id}/variant")
async def get_step_variant(
    step_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    variant = await assign_version(db, step_id, user.id)
    return variant or {"version_id": None, "label": "base", "content": None}


# ── Media library ────────────────────────────────────────────────────────


@router.post("/author/courses/{slug}/media")
async def post_media(
    slug: str,
    file: UploadFile = File(...),
    alt: str | None = Form(default=None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    course_id = await _course_id_for_slug(db, slug)
    await _assert_course_author(db, user, course_id)
    return await upload_media(db, course_id, user.id, file, alt)


@router.get("/author/courses/{slug}/media")
async def get_media(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    course_id = await _course_id_for_slug(db, slug)
    await _assert_course_author(db, user, course_id)
    return await list_course_media(db, course_id)


@router.delete("/author/courses/{slug}/media/{media_id}")
async def delete_media_item(
    slug: str, media_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    course_id = await _course_id_for_slug(db, slug)
    await _assert_course_author(db, user, course_id)
    await delete_media(db, media_id, course_id)
    return {"ok": True}


# ── Review comments (threads) ────────────────────────────────────────────


@router.get("/submissions/{submission_id}/comments")
async def get_submission_comments(
    submission_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    return await list_comments(db, submission_id, user)


@router.post("/submissions/{submission_id}/comments")
async def post_submission_comment(
    submission_id: int, payload: ReviewCommentCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await create_comment(db, submission_id, user, payload.model_dump())


@router.post("/comments/{comment_id}/resolve")
async def post_resolve_comment(
    comment_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await resolve_comment(db, comment_id, user)


# ── Analytics ────────────────────────────────────────────────────────────


@router.get("/author/courses/{slug}/analytics")
async def get_course_analytics(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    course_id = await _course_id_for_slug(db, slug)
    await _assert_course_author(db, user, course_id)
    return await course_flow(db, slug)
