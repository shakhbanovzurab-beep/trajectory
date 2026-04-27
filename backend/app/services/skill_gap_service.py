"""Skill Gap Analysis: compare user skills with market demand."""

from collections import Counter

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.vacancy import Vacancy
from app.models.user import User
from app.services.stats_service import _build_direction_filter
from app.services.cache_service import cache_get, cache_set

CACHE_TTL = 300

KNOWN_SKILLS = [
    "python", "sql", "r", "pandas", "numpy", "scikit-learn", "scipy",
    "matplotlib", "seaborn", "jupyter", "tensorflow", "pytorch", "keras",
    "docker", "kubernetes", "git", "linux", "aws", "gcp", "azure",
    "spark", "hadoop", "kafka", "airflow", "clickhouse", "postgresql",
    "mongodb", "redis", "elasticsearch", "tableau", "power bi", "excel",
    "transformers", "bert", "huggingface", "langchain", "opencv", "yolo",
    "mlflow", "kubeflow", "dvc", "fastapi", "flask", "django",
    "catboost", "xgboost", "lightgbm", "deep learning", "machine learning",
    "nlp", "computer vision", "etl", "dbt", "grafana", "prometheus",
    "ci/cd", "terraform", "ansible", "java", "scala", "go", "c++",
    "react", "javascript", "typescript", "html", "css", "statistics",
    "a/b testing", "hypothesis testing", "regression", "classification",
    "clustering", "time series", "bayesian", "hive", "presto", "trino",
    "mysql", "neo4j",
]


def _extract_user_skills(user: User) -> set[str]:
    """Extract skills from user resume text + onboarding."""
    skills: set[str] = set()

    if user.onboarding and user.onboarding.get("skills"):
        for s in user.onboarding["skills"]:
            skills.add(s.strip().lower())

    if user.resume_text:
        text_lower = user.resume_text.lower()
        for skill in KNOWN_SKILLS:
            if skill in text_lower:
                skills.add(skill)

    return skills


def _compute_mid_salary(sal_from: int | None, sal_to: int | None) -> int:
    if sal_from and sal_to:
        return (sal_from + sal_to) // 2
    return sal_from or sal_to or 0


def _process_vacancy_skills(rows: list) -> tuple[Counter, dict[str, list[int]], int]:
    skill_counts: Counter[str] = Counter()
    skill_salary: dict[str, list[int]] = {}
    total = len(rows)
    for skills_list, sal_from, sal_to in rows:
        if not skills_list:
            continue
        for s in skills_list:
            sl = s.lower()
            skill_counts[sl] += 1
            if sal_from or sal_to:
                skill_salary.setdefault(sl, []).append(_compute_mid_salary(sal_from, sal_to))
    return skill_counts, skill_salary, total


async def get_skill_gap(db: AsyncSession, user: User) -> dict:
    direction = user.onboarding.get("desired_direction") if user.onboarding else None

    cache_key = f"skill_gap:{user.id}:{direction or 'all'}"
    cached = await cache_get(cache_key)
    if cached:
        return cached

    user_skills = _extract_user_skills(user)

    filters = [Vacancy.archived == False]
    direction_filter = _build_direction_filter(direction)
    if direction_filter is not None:
        filters.append(direction_filter)

    result = await db.execute(select(Vacancy.key_skills, Vacancy.salary_from, Vacancy.salary_to).where(*filters))
    skill_counts, skill_salary, total_vacancies = _process_vacancy_skills(result.fetchall())

    top_market = skill_counts.most_common(30)

    matching = []
    missing = []
    for skill, count in top_market:
        demand_pct = round(count / total_vacancies * 100, 1) if total_vacancies else 0
        salaries = skill_salary.get(skill, [])
        avg_salary = int(sum(salaries) / len(salaries)) if salaries else 0
        entry = {"skill": skill, "demandCount": count, "demandPercent": demand_pct, "avgSalary": avg_salary}
        (matching if skill in user_skills else missing).append(entry)

    user_only = []
    top_market_set = {sk for sk, _ in top_market}
    for s in user_skills:
        if s not in top_market_set:
            cnt = skill_counts.get(s, 0)
            user_only.append({
                "skill": s, "demandCount": cnt,
                "demandPercent": round(cnt / total_vacancies * 100, 1) if total_vacancies else 0,
            })

    top20_skills = {s for s, _ in skill_counts.most_common(20)}
    score = round(len(user_skills & top20_skills) / max(len(top20_skills), 1) * 100)

    resume_quality = _assess_resume_quality(user, user_skills)

    result_data = {
        "score": score,
        "totalVacancies": total_vacancies,
        "direction": direction,
        "userSkillsCount": len(user_skills),
        "matchingSkills": matching,
        "missingSkills": missing[:15],
        "nicheSkills": sorted(user_only, key=lambda x: x["demandCount"], reverse=True),
        "resumeQuality": resume_quality,
    }

    await cache_set(cache_key, result_data, CACHE_TTL)
    return result_data


def _assess_resume_quality(user: User, user_skills: set[str]) -> dict:
    """Score resume completeness and give actionable tips."""
    checks = {
        "has_resume": bool(user.resume_text and len(user.resume_text.strip()) > 50),
        "has_onboarding": bool(user.onboarding),
        "has_job_title": bool(user.job_title),
        "has_skills": len(user_skills) >= 3,
        "has_direction": bool(user.onboarding and user.onboarding.get("desired_direction")),
        "resume_length_ok": bool(user.resume_text and len(user.resume_text) >= 300),
    }
    score = sum(checks.values())
    total = len(checks)
    pct = round(score / total * 100)

    tips = []
    if not checks["has_resume"]:
        tips.append("Загрузите резюме — это главный сигнал для рекомендаций")
    if not checks["has_onboarding"]:
        tips.append("Пройдите онбординг — это улучшит точность подбора")
    if not checks["has_skills"]:
        tips.append("Добавьте минимум 3 навыка в профиль")
    if not checks["has_direction"]:
        tips.append("Укажите желаемое направление в онбординге")
    if not checks["resume_length_ok"] and checks["has_resume"]:
        tips.append("Резюме слишком короткое — добавьте опыт и проекты")

    return {"score": pct, "checks": checks, "tips": tips}
