"""Sandbox API — code execution and problem bank for live coding challenges."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.models.user import User
from app.services import sandbox_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/sandbox", tags=["sandbox"])


class RunCodeRequest(BaseModel):
    problem_id: str
    code: str


@router.get("/problems")
async def list_problems(current_user: User = Depends(get_current_user)):
    """List all Blind 75 problems (summary, no test cases)."""
    return sandbox_service.list_problems()


@router.get("/problems/{problem_id}")
async def get_problem(
    problem_id: str,
    current_user: User = Depends(get_current_user),
):
    """Get full problem details for display in the coding panel."""
    problem = sandbox_service.get_problem(problem_id)
    if not problem:
        raise HTTPException(404, "Problem not found")
    return problem


@router.post("/run")
async def run_code(
    body: RunCodeRequest,
    current_user: User = Depends(get_current_user),
):
    """Execute user code against predefined test cases."""
    return sandbox_service.run_code(body.problem_id, body.code)
