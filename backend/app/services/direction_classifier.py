"""Vacancy direction classifier: heuristic scoring + DeepSeek AI fallback.

Two-tier approach:
1. Keyword/skill heuristic with priority ordering and exclusion rules.
2. DeepSeek AI classification for low-confidence or ambiguous results.
"""

from __future__ import annotations

import logging
import re

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Valid directions (canonical list, ordered from specific to generic)
# ---------------------------------------------------------------------------

VALID_DIRECTIONS: list[str] = [
    "LLM Engineer",
    "CV Engineer",
    "NLP Engineer",
    "RecSys Engineer",
    "MLOps Engineer",
    "Data Engineer",
    "Deep Learning Engineer",
    "ML Engineer",
    "Data Scientist",
    "BI Analyst",
    "Time Series Specialist",
    "Data Analyst",
]

# ---------------------------------------------------------------------------
# Heuristic rules: keywords, skills, and exclusions
# ---------------------------------------------------------------------------

_RULES: dict[str, dict[str, list[str]]] = {
    "LLM Engineer": {
        "title_phrases": [
            "llm", "large language model", "генеративный ии",
            "prompt engineer", "gpt", "чат-бот", "chatbot",
            "генеративные модели", "generative ai",
        ],
        "desc_keywords": [
            "llm", "large language model", "prompt engineering",
            "rag", "retrieval augmented", "fine-tuning",
            "генеративный", "chatgpt", "gpt-4",
        ],
        "skills": [
            "langchain", "rag", "fine-tuning", "prompt engineering",
            "openai", "llama", "vllm", "ollama", "llamaindex",
            "mistral", "anthropic", "gemini", "huggingface",
            "lora", "qlora", "peft",
        ],
        "exclude_title": [],
    },
    "CV Engineer": {
        "title_phrases": [
            "computer vision", "cv engineer", "компьютерное зрение",
            "image recognition", "обработка изображений",
            "видеоаналитик", "video analytics",
        ],
        "desc_keywords": [
            "computer vision", "object detection", "image segmentation",
            "image classification", "видеоаналитик", "обработка изображений",
        ],
        "skills": [
            "opencv", "yolo", "detectron", "segmentation",
            "image processing", "mmdetection", "ultralytics",
            "mediapipe", "albumentations", "torchvision",
        ],
        "exclude_title": [],
    },
    "NLP Engineer": {
        "title_phrases": [
            "nlp", "natural language processing",
            "обработка естественного языка", "обработка текста",
            "text mining", "nlp engineer",
        ],
        "desc_keywords": [
            "nlp", "natural language", "text classification",
            "named entity", "sentiment analysis", "text mining",
            "обработка текста", "морфологический анализ",
        ],
        "skills": [
            "transformers", "bert", "spacy", "nltk", "huggingface",
            "natasha", "sentencepiece", "word2vec", "fasttext",
            "gensim", "roberta", "t5",
        ],
        "exclude_title": [],
    },
    "RecSys Engineer": {
        "title_phrases": [
            "recsys", "recommender system", "рекомендательные системы",
            "recommendation engine", "рекомендательный",
            "recommendation", "персонализация",
        ],
        "desc_keywords": [
            "рекомендательн", "recommender", "recommendation",
            "collaborative filtering", "content-based filtering",
            "персонализация", "ranking model",
        ],
        "skills": [
            "implicit", "lightfm", "collaborative filtering",
            "als", "content-based filtering", "matrix factorization",
            "surprise", "recbole",
        ],
        "exclude_title": [],
    },
    "MLOps Engineer": {
        "title_phrases": [
            "mlops", "ml ops", "ml platform", "ml infrastructure",
            "ml инфраструктура", "mlops engineer",
            "machine learning operations", "ml devops",
        ],
        "desc_keywords": [
            "mlops", "ml pipeline", "model deployment",
            "model serving", "feature store", "ml platform",
            "model monitoring", "model registry",
        ],
        "skills": [
            "kubeflow", "mlflow", "dvc", "bentoml", "seldon",
            "triton", "argo", "feature store", "clearml",
            "wandb", "weights & biases", "sagemaker",
            "vertex ai", "feast",
        ],
        "exclude_title": [],
    },
    "Data Engineer": {
        "title_phrases": [
            "data engineer", "инженер данных", "дата инженер",
            "etl developer", "etl разработчик",
            "инженер etl", "pipeline engineer",
            "big data engineer", "big data инженер",
            "data platform engineer",
        ],
        "desc_keywords": [
            "etl", "data pipeline", "data warehouse",
            "data lake", "хранилище данных", "озеро данных",
            "batch processing", "stream processing",
            "data ingestion", "data integration",
        ],
        "skills": [
            "spark", "airflow", "hadoop", "kafka", "clickhouse",
            "dbt", "nifi", "flink", "hive", "greenplum",
            "presto", "trino", "databricks", "snowflake",
            "bigquery", "redshift", "vertica", "dagster",
            "prefect", "luigi",
        ],
        "exclude_title": [
            "analyst", "аналитик", "scientist",
        ],
    },
    "Deep Learning Engineer": {
        "title_phrases": [
            "deep learning", "глубокое обучение", "нейросет",
            "neural network", "нейронные сети",
            "dl engineer", "deep learning engineer",
        ],
        "desc_keywords": [
            "deep learning", "neural network", "глубокое обучение",
            "нейронная сеть", "нейросет",
        ],
        "skills": [
            "pytorch", "tensorflow", "cuda", "cnn", "rnn",
            "gan", "autoencoder", "attention mechanism",
            "jax", "onnx", "tensorrt",
        ],
        "exclude_title": [],
    },
    "ML Engineer": {
        "title_phrases": [
            "ml engineer", "machine learning engineer",
            "инженер ml", "инженер машинного обучения",
            "machine learning", "ml разработчик",
            "ml-инженер", "ml специалист",
        ],
        "desc_keywords": [
            "machine learning", "машинное обучение",
            "model training", "feature engineering",
            "gradient boosting", "ensemble",
        ],
        "skills": [
            "scikit-learn", "xgboost", "catboost", "lightgbm",
            "feature engineering", "model training",
            "optuna", "hyperopt", "shap", "lime",
        ],
        "exclude_title": [
            "analyst", "аналитик",
        ],
    },
    "Data Scientist": {
        "title_phrases": [
            "data scientist", "data science",
            "датасаентист", "дата саентист",
            "исследователь данных", "ds engineer",
        ],
        "desc_keywords": [
            "data science", "statistical modeling",
            "hypothesis testing", "a/b testing",
            "эксперименты", "статистическое моделирование",
        ],
        "skills": [
            "scikit-learn", "statistics", "a/b testing",
            "hypothesis testing", "statistical modeling",
            "scipy", "statsmodels", "bayesian",
            "causal inference",
        ],
        "exclude_title": [
            "engineer", "инженер", "analyst", "аналитик",
        ],
    },
    "BI Analyst": {
        "title_phrases": [
            "bi analyst", "business intelligence",
            "bi аналитик", "bi-аналитик", "bi разработчик",
            "bi developer", "bi-разработчик",
            "бизнес-аналитик", "business analyst",
        ],
        "desc_keywords": [
            "business intelligence", "дашборд", "dashboard",
            "отчётность", "reporting", "визуализация данных",
            "data visualization",
        ],
        "skills": [
            "tableau", "power bi", "looker", "superset",
            "metabase", "qlik", "datagrip", "qlikview",
            "qliksense", "datastudio", "google data studio",
        ],
        "exclude_title": [],
    },
    "Time Series Specialist": {
        "title_phrases": [
            "time series", "временные ряды", "forecasting",
            "прогнозирование", "temporal", "прогнозист",
        ],
        "desc_keywords": [
            "time series", "временные ряды", "forecasting",
            "прогнозирование", "temporal data",
            "anomaly detection", "обнаружение аномалий",
        ],
        "skills": [
            "prophet", "arima", "sarima", "lstm",
            "temporal fusion", "statsmodels", "darts",
            "neuralprophet", "tsfresh",
        ],
        "exclude_title": [],
    },
    "Data Analyst": {
        "title_phrases": [
            "data analyst", "аналитик данных", "дата аналитик",
            "дата-аналитик", "продуктовый аналитик",
            "product analyst", "аналитик продукта",
            "маркетинговый аналитик", "marketing analyst",
            "финансовый аналитик данных",
            "web analyst", "веб-аналитик",
            "системный аналитик данных",
        ],
        "desc_keywords": [
            "анализ данных", "data analysis", "аналитика продукта",
            "product analytics", "когортный анализ",
            "cohort analysis", "воронки", "funnel",
            "метрики продукта", "product metrics",
        ],
        "skills": [
            "sql", "excel", "redash", "google analytics",
            "amplitude", "mixpanel", "jupyter",
        ],
        "exclude_title": [
            "engineer", "инженер", "scientist",
            "ml", "machine learning", "deep learning",
        ],
    },
}

# Direction check order: specific first, generic last
_CHECK_ORDER: list[str] = [
    "LLM Engineer",
    "CV Engineer",
    "NLP Engineer",
    "RecSys Engineer",
    "MLOps Engineer",
    "Data Engineer",
    "Deep Learning Engineer",
    "ML Engineer",
    "Time Series Specialist",
    "Data Scientist",
    "BI Analyst",
    "Data Analyst",
]


# ---------------------------------------------------------------------------
# Heuristic scoring
# ---------------------------------------------------------------------------

def _score_direction(
    direction: str,
    title_lower: str,
    desc_lower: str,
    skills_lower: list[str],
) -> float:
    """Compute heuristic score for a single direction."""
    rules = _RULES[direction]
    score = 0.0

    # Check exclusions: if title contains an exclusion keyword, penalize
    for ex in rules.get("exclude_title", []):
        if ex in title_lower:
            score -= 5.0

    # Title phrase matches (high weight)
    for phrase in rules["title_phrases"]:
        if phrase in title_lower:
            score += 4.0

    # Description keyword matches
    for kw in rules["desc_keywords"]:
        if kw in desc_lower:
            score += 1.0

    # Skill matches (from key_skills array)
    for sk in rules["skills"]:
        if sk in skills_lower:
            score += 2.5
        elif sk in desc_lower:
            score += 0.5

    return score


def _heuristic_classify(
    title: str,
    description: str,
    key_skills: list[str],
    hint: str | None = None,
) -> tuple[str, float, bool]:
    """Return (direction, score, is_confident).

    is_confident=True means the heuristic is certain enough,
    False means DeepSeek should be consulted.
    """
    title_lower = title.lower()
    desc_lower = description.lower() if description else ""
    skills_lower = [s.lower() for s in key_skills]

    scores: dict[str, float] = {}
    for direction in _CHECK_ORDER:
        scores[direction] = _score_direction(
            direction, title_lower, desc_lower, skills_lower,
        )

    ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    best_dir, best_score = ranked[0]
    second_score = ranked[1][1] if len(ranked) > 1 else 0.0

    # Confidence rules
    if best_score <= 0:
        # Nothing matched — use hint or defer to AI
        if hint and hint in VALID_DIRECTIONS:
            return hint, 0.0, False
        return "Data Scientist", 0.0, False

    margin = best_score - second_score
    is_confident = best_score >= 4.0 and margin >= 2.0
    return best_dir, best_score, is_confident


# ---------------------------------------------------------------------------
# DeepSeek AI classifier
# ---------------------------------------------------------------------------

_DEEPSEEK_PROMPT = """Классифицируй вакансию в одно из направлений Data Science.

Направления:
{directions}

Вакансия:
Название: {title}
Ключевые навыки: {skills}
Описание (фрагмент): {desc_fragment}

Ответь ТОЛЬКО названием направления из списка выше, без пояснений."""


async def _classify_with_deepseek(
    title: str,
    key_skills: list[str],
    description: str,
) -> str | None:
    """Ask DeepSeek to classify a single vacancy. Returns direction or None."""
    from app.config import settings

    if not settings.deepseek_api_key:
        return None

    directions_str = "\n".join(f"- {d}" for d in VALID_DIRECTIONS)
    skills_str = ", ".join(key_skills[:20]) if key_skills else "не указаны"
    desc_fragment = (description[:600] + "...") if len(description) > 600 else description
    desc_fragment = re.sub(r"<[^>]+>", " ", desc_fragment)

    prompt = _DEEPSEEK_PROMPT.format(
        directions=directions_str,
        title=title,
        skills=skills_str,
        desc_fragment=desc_fragment,
    )

    try:
        import httpx
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{settings.deepseek_base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.deepseek_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": "deepseek-chat",
                    "messages": [{"role": "user", "content": prompt}],
                    "max_tokens": 30,
                    "temperature": 0.0,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            answer = data["choices"][0]["message"]["content"].strip()

        # Track tokens
        usage = data.get("usage", {})
        if usage:
            from app.services import token_tracking_service as _tok
            await _tok.record(
                "deepseek-chat", "direction_classifier",
                usage.get("prompt_tokens", 0),
                usage.get("completion_tokens", 0),
            )

        # Validate answer is a known direction
        for valid in VALID_DIRECTIONS:
            if valid.lower() == answer.lower():
                return valid
        # Fuzzy match: direction name contained in answer
        for valid in VALID_DIRECTIONS:
            if valid.lower() in answer.lower():
                return valid

        logger.warning("DeepSeek returned unknown direction: %s", answer)
        return None
    except Exception:
        logger.exception("DeepSeek direction classification failed")
        return None


async def _classify_batch_deepseek(
    items: list[dict],
) -> dict[int, str]:
    """Classify multiple vacancies in a single DeepSeek call.

    Each item: {"idx": int, "title": str, "skills": list, "desc": str}.
    Returns {idx: direction}.
    """
    from app.config import settings

    if not settings.deepseek_api_key or not items:
        return {}

    directions_str = "\n".join(f"- {d}" for d in VALID_DIRECTIONS)
    lines = []
    for item in items[:20]:  # max 20 per batch
        skills = ", ".join(item["skills"][:10]) or "не указаны"
        desc = re.sub(r"<[^>]+>", " ", item["desc"][:200])
        lines.append(f'{item["idx"]}|{item["title"]}|{skills}|{desc}')

    vacancies_block = "\n".join(lines)
    prompt = (
        f"Классифицируй каждую вакансию в одно из направлений Data Science.\n\n"
        f"Направления:\n{directions_str}\n\n"
        f"Вакансии (формат: номер|название|навыки|описание):\n"
        f"{vacancies_block}\n\n"
        f"Ответь строго в формате: номер|направление (по одной строке на вакансию)."
    )

    try:
        import httpx
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{settings.deepseek_base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.deepseek_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": "deepseek-chat",
                    "messages": [{"role": "user", "content": prompt}],
                    "max_tokens": 500,
                    "temperature": 0.0,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            answer = data["choices"][0]["message"]["content"].strip()

        usage = data.get("usage", {})
        if usage:
            from app.services import token_tracking_service as _tok
            await _tok.record(
                "deepseek-chat", "direction_classifier",
                usage.get("prompt_tokens", 0),
                usage.get("completion_tokens", 0),
            )

        valid_set = {d.lower(): d for d in VALID_DIRECTIONS}
        result: dict[int, str] = {}
        for line in answer.splitlines():
            parts = line.strip().split("|")
            if len(parts) >= 2:
                try:
                    idx = int(parts[0].strip())
                except ValueError:
                    continue
                direction_raw = parts[1].strip().lower()
                if direction_raw in valid_set:
                    result[idx] = valid_set[direction_raw]
        return result
    except Exception:
        logger.exception("DeepSeek batch classification failed")
        return {}


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def classify_direction(
    title: str,
    description: str,
    key_skills: list[str],
    hint: str | None = None,
) -> str:
    """Synchronous heuristic-only classification (used during parsing).

    Construction-domain mode: when a hint is provided by the parser query map,
    trust it directly and skip the DS-tuned heuristic to avoid misclassifying
    construction roles as Data Scientist.
    """
    if hint:
        return hint
    direction, _score, _confident = _heuristic_classify(
        title, description, key_skills, hint,
    )
    return direction


async def classify_direction_ai(
    title: str,
    description: str,
    key_skills: list[str],
    hint: str | None = None,
) -> str:
    """Async classification: heuristic first, DeepSeek fallback if unsure."""
    direction, score, confident = _heuristic_classify(
        title, description, key_skills, hint,
    )
    if confident:
        return direction

    ai_direction = await _classify_with_deepseek(title, key_skills, description)
    if ai_direction:
        logger.info(
            "AI reclassified '%s': %s -> %s (heuristic score=%.1f)",
            title[:60], direction, ai_direction, score,
        )
        return ai_direction

    return direction
