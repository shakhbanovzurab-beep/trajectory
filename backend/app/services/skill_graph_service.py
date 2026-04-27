import logging
from collections import Counter

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.skill import SkillRelationship
from app.models.vacancy import Vacancy
from app.services.cache_service import cache_get, cache_set, cache_delete_pattern

logger = logging.getLogger(__name__)

SKILL_GROUPS = {
    "core": {
        "python",
        "sql",
        "pandas",
        "numpy",
        "scikit-learn",
        "scipy",
        "matplotlib",
        "seaborn",
        "jupyter",
        "r",
        "statsmodels",
    },
    "analytics": {
        "excel",
        "tableau",
        "power bi",
        "powerbi",
        "looker",
        "superset",
        "metabase",
        "redash",
        "google analytics",
        "bi",
        "qlik",
    },
    "deep_learning": {"pytorch", "tensorflow", "cuda", "keras", "onnx", "caffe", "mxnet", "jax", "deep learning"},
    "data_engineering": {
        "spark",
        "hadoop",
        "kafka",
        "airflow",
        "clickhouse",
        "dbt",
        "flink",
        "hive",
        "nifi",
        "greenplum",
        "etl",
        "postgresql",
        "mysql",
        "mongodb",
        "redis",
        "elasticsearch",
        "presto",
        "trino",
    },
    "mlops": {
        "docker",
        "kubernetes",
        "mlflow",
        "kubeflow",
        "dvc",
        "bentoml",
        "seldon",
        "triton",
        "argo",
        "terraform",
        "ci/cd",
        "git",
        "linux",
        "aws",
        "gcp",
        "azure",
        "ansible",
    },
    "nlp": {
        "transformers",
        "bert",
        "spacy",
        "nltk",
        "huggingface",
        "natasha",
        "langchain",
        "gpt",
        "llm",
        "chatgpt",
        "openai",
    },
    "cv": {"opencv", "yolo", "detectron", "mmdetection", "ultralytics", "pillow", "albumentations"},
    "statistics": {
        "a/b testing",
        "a/b",
        "statistics",
        "bayesian",
        "hypothesis testing",
        "regression",
        "classification",
        "clustering",
        "time series",
        "catboost",
        "xgboost",
        "lightgbm",
        "random forest",
    },
}

CACHE_TTL = 600


def _get_group(skill: str) -> str:
    sl = skill.lower()
    for group, skills in SKILL_GROUPS.items():
        if sl in skills:
            return group
    return "other"


async def get_skill_graph(db: AsyncSession) -> dict:
    cache_key = "skill_graph"
    cached = await cache_get(cache_key)
    if cached:
        return cached

    # 1) Get relationships (1 query)
    rels = await db.execute(select(SkillRelationship).where(SkillRelationship.co_occurrence_count > 2))
    relationships = rels.scalars().all()

    skill_set: set[str] = set()
    links = []
    for r in relationships:
        skill_set.add(r.skill_a)
        skill_set.add(r.skill_b)
        links.append({"source": r.skill_a, "target": r.skill_b, "weight": r.co_occurrence_count})

    # 2) Count skill occurrences in ONE pass (1 query instead of N)
    skills_result = await db.execute(select(Vacancy.key_skills).where(Vacancy.archived == False))
    skill_counts: Counter[str] = Counter()
    for (skills_list,) in skills_result.fetchall():
        if skills_list:
            for s in skills_list:
                if s in skill_set:
                    skill_counts[s] += 1

    nodes = [{"id": skill, "group": _get_group(skill), "val": skill_counts.get(skill, 0)} for skill in skill_set]

    result = {"nodes": nodes, "links": links}
    await cache_set(cache_key, result, CACHE_TTL)
    return result


async def invalidate_cache():
    await cache_delete_pattern("skill_graph*")
