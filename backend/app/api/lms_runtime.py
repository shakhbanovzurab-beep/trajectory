"""Authenticated course runtime: enroll, progress, submissions, stats."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.lms import LMSEnrollment
from app.models.user import User
from app.schemas.lms import (
    AIExplainRequest, AIExplainResponse,
    CodeTaskSubmit, NoteCreate, ProgressUpdate, ProjectSubmit,
    QuizAnswer, QuizCheckRequest, QuizCheckResponse,
    SQLRunRequest, SQLSubmitRequest, SqlSchemaResponse,
)
from app.services.auth_service import get_current_user, require_pro
from app.services.lms_course_service import (
    enroll_user, get_course_by_slug, user_enrollments,
)
from app.services.lms_ai_service import explain_fragment
from app.services.lms_mentor_service import (
    create_submission, ensure_submission_allowed, user_submissions,
)
from app.services.lms_notes_service import (
    create_note, delete_note, list_user_notes,
)
from app.services.lms_progress_service import (
    get_step_or_404, get_user_stats, record_progress, user_certificates,
)
from app.services.lms_quiz_service import grade_quiz
from app.services.lms_sql_service import (
    grade_sql_result, introspect_schema, run_student_sql,
)

router = APIRouter(prefix="/learn", tags=["learn"])


@router.post("/courses/{slug}/enroll")
async def enroll_in_course(
    slug: str,
    user: User = Depends(require_pro),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    course = await get_course_by_slug(db, slug)
    enrollment = await enroll_user(db, user.id, course)
    return {"enrollment_id": enrollment.id, "course_id": course.id}


@router.get("/my/enrollments")
async def get_my_enrollments(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    return await user_enrollments(db, user.id)


@router.get("/my/stats")
async def get_my_stats(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await get_user_stats(db, user.id)


@router.get("/my/certificates")
async def get_my_certificates(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    return await user_certificates(db, user.id)


@router.post("/steps/{step_id}/progress")
async def update_step_progress(
    step_id: int,
    payload: ProgressUpdate,
    user: User = Depends(require_pro),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await record_progress(
        db, user.id, step_id, payload.state, payload.score, dict(payload.data or {}),
    )


async def _enrollment_for_step_course(
    db: AsyncSession, user_id: str, step_id: int,
) -> LMSEnrollment:
    from app.models.lms import LMSLesson, LMSModule, LMSStep

    r = await db.execute(
        select(LMSModule.course_id)
        .join(LMSLesson, LMSLesson.module_id == LMSModule.id)
        .join(LMSStep, LMSStep.lesson_id == LMSLesson.id)
        .where(LMSStep.id == step_id),
    )
    course_id = r.scalar_one_or_none()
    if course_id is None:
        raise HTTPException(status_code=404, detail="Шаг не найден")
    e = await db.execute(
        select(LMSEnrollment).where(
            LMSEnrollment.user_id == user_id,
            LMSEnrollment.course_id == int(course_id),
        ),
    )
    enrollment = e.scalar_one_or_none()
    if not enrollment:
        raise HTTPException(status_code=403, detail="Сначала запишитесь на курс")
    return enrollment


@router.post("/steps/{step_id}/submit/quiz")
async def submit_quiz(
    step_id: int,
    payload: QuizAnswer,
    user: User = Depends(require_pro),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    step = await get_step_or_404(db, step_id)
    if step.step_type != "quiz":
        raise HTTPException(status_code=400, detail="Шаг не является квизом")
    expected = (step.content or {}).get("answers") or {}
    correct = sum(1 for k, v in expected.items() if payload.answers.get(k) == v)
    score = int(round(100 * correct / max(1, len(expected))))
    passed = score >= int((step.content or {}).get("pass_score", 60))
    return await record_progress(
        db, user.id, step_id,
        "completed" if passed else "failed",
        score, {"answers": payload.answers},
    )


@router.post("/steps/{step_id}/submit/code")
async def submit_code_task(
    step_id: int,
    payload: CodeTaskSubmit,
    user: User = Depends(require_pro),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    step = await get_step_or_404(db, step_id)
    if step.step_type not in ("code_task", "notebook"):
        raise HTTPException(status_code=400, detail="Шаг не принимает код")
    enrollment = await _enrollment_for_step_course(db, user.id, step_id)
    auto_grade = {
        "passed": bool(payload.passed),
        "tests": payload.test_results,
    }
    await create_submission(
        db, user.id, enrollment.id, step,
        content={"code": payload.code},
        artifact_s3_key=None,
        auto_grade=auto_grade,
    )
    state = "completed" if payload.passed else "failed"
    score = 100 if payload.passed else 0
    result = await record_progress(
        db, user.id, step_id, state, score, {"code_len": len(payload.code)},
    )
    result["auto_grade"] = auto_grade
    return result


@router.post("/steps/{step_id}/submit/project")
async def submit_project(
    step_id: int,
    payload: ProjectSubmit,
    user: User = Depends(require_pro),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    step = await get_step_or_404(db, step_id)
    if step.step_type != "project":
        raise HTTPException(status_code=400, detail="Шаг не является проектом")
    enrollment = await ensure_submission_allowed(
        db, user.id, (await _enrollment_for_step_course(db, user.id, step_id)).id,
    )
    sub = await create_submission(
        db, user.id, enrollment.id, step,
        content={"notes": payload.notes or ""},
        artifact_s3_key=payload.artifact_s3_key,
        auto_grade=None,
    )
    await db.commit()
    await record_progress(
        db, user.id, step_id, "in_progress", None,
        {"submission_id": sub.id, "awaiting_review": True},
    )
    return {"submission_id": sub.id, "status": sub.status}


@router.get("/steps/{step_id}/submissions")
async def my_step_submissions(
    step_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    return await user_submissions(db, user.id, step_id)


@router.post("/notes")
async def add_note(
    payload: NoteCreate,
    user: User = Depends(require_pro),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await create_note(
        db, user.id, payload.step_id, payload.text, payload.context,
    )


@router.get("/notes")
async def get_notes(
    course_id: int | None = None,
    step_id: int | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    return await list_user_notes(db, user.id, course_id, step_id)


@router.delete("/notes/{note_id}")
async def remove_note(
    note_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await delete_note(db, user.id, note_id)
    return {"deleted": note_id}


@router.post("/sql/run")
async def sql_run(
    payload: SQLRunRequest,
    user: User = Depends(require_pro),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await get_step_or_404(db, payload.step_id)
    return await run_student_sql(payload.query)


@router.post("/steps/{step_id}/submit/sql")
async def submit_sql(
    step_id: int,
    payload: SQLSubmitRequest,
    user: User = Depends(require_pro),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    if payload.step_id != step_id:
        raise HTTPException(status_code=400, detail="step_id mismatch")
    step = await get_step_or_404(db, step_id)
    if step.step_type != "sql":
        raise HTTPException(status_code=400, detail="Шаг не является SQL-задачей")
    result = await run_student_sql(payload.query)
    expected = (step.content or {}).get("expected") or {}
    grade = grade_sql_result(result, expected) if expected else {
        "passed": False, "reason": "Эталонный результат не задан",
    }
    progress = await record_progress(
        db, user.id, step_id,
        "completed" if grade["passed"] else "failed",
        100 if grade["passed"] else 0,
        {"query": payload.query[:10_000]},
    )
    return {"result": result, "grade": grade, "progress": progress}


@router.get("/sql/schema", response_model=SqlSchemaResponse)
async def sql_schema(
    user: User = Depends(require_pro),
) -> SqlSchemaResponse:
    schemas = await introspect_schema()
    return SqlSchemaResponse(schemas=schemas)


@router.post("/quiz/check", response_model=QuizCheckResponse)
async def quiz_check(
    payload: QuizCheckRequest,
    user: User = Depends(require_pro),
    db: AsyncSession = Depends(get_db),
) -> QuizCheckResponse:
    step = await get_step_or_404(db, payload.step_id)
    if step.step_type != "quiz":
        raise HTTPException(status_code=400, detail="Шаг не является квизом")
    result = await grade_quiz(db, user.id, step, payload.answers)
    return QuizCheckResponse(**result)


@router.post("/ai/explain", response_model=AIExplainResponse)
async def ai_explain(
    payload: AIExplainRequest,
    user: User = Depends(require_pro),
    db: AsyncSession = Depends(get_db),
) -> AIExplainResponse:
    step = await get_step_or_404(db, payload.step_id)
    answer = await explain_fragment(
        payload.fragment,
        step_title=step.title,
        context=payload.context,
        question=payload.question,
    )
    return AIExplainResponse(answer=answer)
