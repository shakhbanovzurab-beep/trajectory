"""Git-задачи через GitHub: каждый студент подключает свой GitHub аккаунт
и платформа создаёт реальный репозиторий в его профиле, заливая стартер и
проверяя решения через GitHub REST API.

Flow:
    1. Студент жмёт «Подключить GitHub» → OAuth через /api/integrations/oauth/github
    2. На шаге «git_task» жмёт «Создать репозиторий»
        → POST /user/repos  — имя `trajectory-<course>-<step>`
        → PUT /repos/{owner}/{repo}/contents/{path} для каждого starter-файла
        → сохраняем owner/repo_name/html_url в lms_git_repos
    3. Студент клонирует по https://github.com/<login>/<repo>.git, работает
        локально и пушит на свой GitHub (PAT или credential helper — его дело).
    4. «Проверить решение» дергает GitHub REST API:
        - file_exists / file_contains  → GET /repos/.../contents/{path}
        - branch_exists                → GET /repos/.../branches/{branch}
        - commit_count_min             → GET /repos/.../commits?per_page=100
"""

from __future__ import annotations

import base64
import logging
from typing import Any

import httpx
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import LMSCourse, LMSGitRepo, LMSLesson, LMSModule, LMSStep
from app.models.oauth_account import OAuthAccount
from app.services import oauth_service

logger = logging.getLogger(__name__)

GITHUB_API = "https://api.github.com"


async def _github_account(
    db: AsyncSession, user_id: str,
) -> OAuthAccount | None:
    q = select(OAuthAccount).where(
        OAuthAccount.user_id == user_id,
        OAuthAccount.provider == "github",
        OAuthAccount.status.in_(("active", "refreshing")),
    ).limit(1)
    return (await db.execute(q)).scalar_one_or_none()


async def _require_token(db: AsyncSession, user_id: str) -> tuple[str, str]:
    """Return (access_token, github_login) or raise 412 if GitHub not linked."""
    account = await _github_account(db, user_id)
    if account is None:
        raise HTTPException(
            412, "Нужно подключить GitHub в настройках интеграций",
        )
    token = await oauth_service.get_access_token(db=db, account_id=account.id)
    return token, account.display_name or account.external_account_id


def _headers(token: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }


async def _http() -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=20)


async def _course_slug_for_step(
    db: AsyncSession, step_id: int,
) -> str:
    q = (
        select(LMSCourse.slug)
        .join(LMSModule, LMSModule.course_id == LMSCourse.id)
        .join(LMSLesson, LMSLesson.module_id == LMSModule.id)
        .join(LMSStep, LMSStep.lesson_id == LMSLesson.id)
        .where(LMSStep.id == step_id)
    )
    slug = (await db.execute(q)).scalar_one_or_none()
    return slug or f"step{step_id}"


def _repo_name(course_slug: str, step_slug: str) -> str:
    raw = f"trajectory-{course_slug}-{step_slug}".lower()
    safe = "".join(ch if (ch.isalnum() or ch in "-_") else "-" for ch in raw)
    return safe[:90]


async def _create_github_repo(
    token: str, repo: str, description: str,
) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(
            f"{GITHUB_API}/user/repos",
            headers=_headers(token),
            json={
                "name": repo, "description": description,
                "private": False, "auto_init": True,
                "default_branch": "main",
            },
        )
    if resp.status_code == 422:
        # "name already exists" — fetch and reuse
        async with httpx.AsyncClient(timeout=20) as client:
            who = await client.get(f"{GITHUB_API}/user", headers=_headers(token))
            who.raise_for_status()
            owner = who.json()["login"]
            existing = await client.get(
                f"{GITHUB_API}/repos/{owner}/{repo}", headers=_headers(token),
            )
        if existing.status_code == 200:
            return existing.json()
    if resp.status_code >= 400:
        raise HTTPException(
            502, f"GitHub API {resp.status_code}: {resp.text[:200]}",
        )
    return resp.json()


async def _put_file(
    token: str, owner: str, repo: str, path: str, body: str, branch: str,
) -> None:
    content_b64 = base64.b64encode(body.encode("utf-8")).decode("ascii")
    url = f"{GITHUB_API}/repos/{owner}/{repo}/contents/{path}"
    # Check if file exists to get its sha (needed to update)
    sha: str | None = None
    async with httpx.AsyncClient(timeout=20) as client:
        head = await client.get(url, headers=_headers(token), params={"ref": branch})
        if head.status_code == 200:
            body_json = head.json()
            if isinstance(body_json, dict):
                sha = body_json.get("sha")
        payload: dict[str, Any] = {
            "message": f"Trajectory: seed {path}",
            "content": content_b64, "branch": branch,
        }
        if sha:
            payload["sha"] = sha
        resp = await client.put(url, headers=_headers(token), json=payload)
    if resp.status_code >= 400:
        logger.warning(
            "Failed to seed %s/%s path=%s code=%s", owner, repo, path, resp.status_code,
        )


async def ensure_repo(
    db: AsyncSession, user_id: str, enrollment_id: int, step_id: int,
) -> dict[str, Any]:
    existing = (
        await db.execute(
            select(LMSGitRepo).where(
                LMSGitRepo.enrollment_id == enrollment_id,
                LMSGitRepo.step_id == step_id,
            ),
        )
    ).scalar_one_or_none()
    step = await db.get(LMSStep, step_id)
    if step is None or step.step_type != "git_task":
        raise HTTPException(404, "git-задача не найдена")
    content = step.content or {}
    if existing:
        return {
            "repo_id": existing.id, "clone_url": existing.clone_url,
            "html_url": existing.repo_path,
            "default_branch": existing.default_branch,
            "instructions": content.get("instructions"),
        }

    token, _login = await _require_token(db, user_id)
    course_slug = await _course_slug_for_step(db, step_id)
    repo_name = _repo_name(course_slug, step.slug)
    created = await _create_github_repo(
        token, repo_name, content.get("instructions", "")[:300] or f"Trajectory {step.title}",
    )
    owner = created["owner"]["login"]
    default_branch = created.get("default_branch") or "main"
    html_url = created["html_url"]
    clone_url = created["clone_url"]
    for path, body in (content.get("starter_files") or {}).items():
        await _put_file(token, owner, repo_name, path, body, default_branch)
    row = LMSGitRepo(
        enrollment_id=enrollment_id, step_id=step_id,
        repo_path=html_url, clone_url=clone_url,
        default_branch=default_branch,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return {
        "repo_id": row.id, "clone_url": clone_url, "html_url": html_url,
        "default_branch": default_branch,
        "instructions": content.get("instructions"),
    }


def _owner_repo_from_clone(clone_url: str) -> tuple[str, str]:
    # https://github.com/{owner}/{repo}.git
    stripped = clone_url.removesuffix(".git")
    parts = stripped.rstrip("/").split("/")
    if len(parts) < 2:
        raise HTTPException(500, "Некорректный clone_url")
    return parts[-2], parts[-1]


async def _check_file(
    client: httpx.AsyncClient, token: str, owner: str, repo: str, branch: str,
    path: str, needle: str | None,
) -> dict[str, Any]:
    url = f"{GITHUB_API}/repos/{owner}/{repo}/contents/{path}"
    resp = await client.get(url, headers=_headers(token), params={"ref": branch})
    if resp.status_code == 404:
        return {"check": "file_exists", "target": path, "ok": False}
    if resp.status_code >= 400:
        return {"check": "file_exists", "target": path, "ok": False,
                "error": f"GitHub {resp.status_code}"}
    data = resp.json()
    if needle is None:
        return {"check": "file_exists", "target": path, "ok": True}
    try:
        body = base64.b64decode(data.get("content", "")).decode("utf-8", "ignore")
    except Exception:  # noqa: BLE001
        body = ""
    ok = needle in body
    return {"check": "file_contains", "target": path, "needle": needle, "ok": ok}


async def _check_branch(
    client: httpx.AsyncClient, token: str, owner: str, repo: str, branch: str,
) -> dict[str, Any]:
    url = f"{GITHUB_API}/repos/{owner}/{repo}/branches/{branch}"
    resp = await client.get(url, headers=_headers(token))
    return {"check": "branch_exists", "branch": branch, "ok": resp.status_code == 200}


async def _check_commits(
    client: httpx.AsyncClient, token: str, owner: str, repo: str, n: int,
) -> dict[str, Any]:
    url = f"{GITHUB_API}/repos/{owner}/{repo}/commits"
    resp = await client.get(url, headers=_headers(token), params={"per_page": 100})
    if resp.status_code != 200:
        return {"check": "commit_count_min", "n": n, "actual": 0, "ok": False}
    count = len(resp.json())
    return {"check": "commit_count_min", "n": n, "actual": count, "ok": count >= n}


async def _run_check(
    client: httpx.AsyncClient, token: str, owner: str, repo: str,
    default_branch: str, check: dict[str, Any],
) -> dict[str, Any]:
    kind = check.get("type")
    if kind == "file_exists":
        return await _check_file(
            client, token, owner, repo, default_branch, check.get("path", ""), None,
        )
    if kind == "file_contains":
        return await _check_file(
            client, token, owner, repo, default_branch,
            check.get("path", ""), check.get("needle", ""),
        )
    if kind == "branch_exists":
        return await _check_branch(
            client, token, owner, repo, check.get("branch", default_branch),
        )
    if kind == "commit_count_min":
        return await _check_commits(
            client, token, owner, repo, int(check.get("n", 1)),
        )
    return {"check": kind or "unknown", "ok": False, "error": "unsupported"}


async def verify(
    db: AsyncSession, user_id: str, enrollment_id: int, step_id: int,
) -> dict[str, Any]:
    repo = (
        await db.execute(
            select(LMSGitRepo).where(
                LMSGitRepo.enrollment_id == enrollment_id,
                LMSGitRepo.step_id == step_id,
            ),
        )
    ).scalar_one_or_none()
    if repo is None:
        raise HTTPException(404, "Репозиторий не инициализирован")
    token, _ = await _require_token(db, user_id)
    owner, repo_name = _owner_repo_from_clone(repo.clone_url)
    step = await db.get(LMSStep, step_id)
    checks = (step.content or {}).get("checks") or [] if step else []
    results: list[dict[str, Any]] = []
    async with httpx.AsyncClient(timeout=20) as client:
        for c in checks:
            results.append(
                await _run_check(
                    client, token, owner, repo_name, repo.default_branch, c,
                ),
            )
    ok = bool(results) and all(r.get("ok") for r in results)
    return {"ok": ok, "checks": results, "hint": None}


async def reset_repo(
    db: AsyncSession, user_id: str, enrollment_id: int, step_id: int,
) -> None:
    repo = (
        await db.execute(
            select(LMSGitRepo).where(
                LMSGitRepo.enrollment_id == enrollment_id,
                LMSGitRepo.step_id == step_id,
            ),
        )
    ).scalar_one_or_none()
    if repo is None:
        raise HTTPException(404, "Репозиторий не найден")
    token, _ = await _require_token(db, user_id)
    owner, repo_name = _owner_repo_from_clone(repo.clone_url)
    async with httpx.AsyncClient(timeout=20) as client:
        await client.delete(
            f"{GITHUB_API}/repos/{owner}/{repo_name}", headers=_headers(token),
        )
    await db.delete(repo)
    await db.commit()


async def is_connected(db: AsyncSession, user_id: str) -> dict[str, Any]:
    account = await _github_account(db, user_id)
    if account is None:
        return {"connected": False}
    return {
        "connected": True,
        "github_login": account.display_name or account.external_account_id,
    }
