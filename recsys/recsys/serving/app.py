"""recsys serving API (Stage 4).

Endpoints:
  POST /v1/recommend/vacancies   student → ranked vacancies/internships
  POST /v1/recommend/students    vacancy → ranked student candidates
  POST /v1/embed/student|item    return a tower embedding (backend stores it)
  POST /v1/feedback              push a nearline event into Redis
  GET  /health/live /health/ready /metrics
"""

from __future__ import annotations

import logging

import numpy as np
from fastapi import BackgroundTasks, FastAPI, Header, HTTPException, Response
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest
from pydantic import BaseModel, Field

from recsys.config import settings
from recsys.features.encoders import encode_student, encode_vacancy, feature_coverage
from recsys.serving import ranking, registry

logger = logging.getLogger(__name__)
app = FastAPI(title="Trajectory recsys", version="1.0.0")

_LATENCY = Histogram("recsys_request_seconds", "Recommendation latency", ["endpoint"])
_FALLBACK = Counter("recsys_cold_total", "Cold-start / low-coverage queries", ["side"])


class RecRequest(BaseModel):
    entity_id: str | None = None
    features: dict = Field(default_factory=dict)
    text_vec: list[float] | None = None
    k: int = settings.serve_topk


class EmbedRequest(BaseModel):
    features: dict = Field(default_factory=dict)
    text_vec: list[float] | None = None


class FeedbackEvent(BaseModel):
    student_id: str
    vacancy_id: str
    action: str


class UpsertRequest(BaseModel):
    entity_id: str
    kind: str  # student | item
    features: dict = Field(default_factory=dict)
    text_vec: list[float] | None = None


@app.on_event("startup")
def _startup() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    registry.reload_if_changed()


def _models() -> registry.ServingModels:
    registry.reload_if_changed()
    models = registry.current()
    if models is None:
        raise HTTPException(status_code=503, detail="no active model — falling back")
    return models


def _require_token(token: str) -> None:
    """Guard service-to-service mutation endpoints with the shared admin token."""
    if not settings.admin_token or token != settings.admin_token:
        raise HTTPException(status_code=403, detail="forbidden")


def _text(req, dim: int) -> np.ndarray:
    if req.text_vec and len(req.text_vec) == dim:
        return np.asarray(req.text_vec, dtype=np.float32)
    return np.zeros(dim, dtype=np.float32)


def _encode_query(models, req: RecRequest, *, is_student: bool) -> tuple[np.ndarray, bool]:
    feats = encode_student(req.features) if is_student else encode_vacancy(req.features)
    cold = feature_coverage(req.features, is_student=is_student) < settings.min_feature_coverage
    vec = models.encode(feats, _text(req, models.config["text_dim"]), is_student=is_student)
    return vec, cold


@app.post("/v1/recommend/vacancies")
def recommend_vacancies(req: RecRequest) -> dict:
    with _LATENCY.labels("vacancies").time():
        models = _models()
        vec, cold = _encode_query(models, req, is_student=True)
        if cold:
            _FALLBACK.labels("student").inc()
        results = ranking.recommend_vacancies(models, vec, req.entity_id, settings.retrieval_topn, req.k)
    return _payload(models, results, cold)


@app.post("/v1/recommend/students")
def recommend_students(req: RecRequest) -> dict:
    with _LATENCY.labels("students").time():
        models = _models()
        vec, cold = _encode_query(models, req, is_student=False)
        if cold:
            _FALLBACK.labels("vacancy").inc()
        results = ranking.recommend_students(models, vec, req.entity_id, settings.retrieval_topn, req.k)
    return _payload(models, results, cold)


def _payload(models, results, cold: bool) -> dict:
    return {"version": models.version, "cold_start": cold, "results": results}


@app.post("/v1/embed/student")
def embed_student(req: EmbedRequest) -> dict:
    return _embed(req, is_student=True)


@app.post("/v1/embed/item")
def embed_item(req: EmbedRequest) -> dict:
    return _embed(req, is_student=False)


def _embed(req: EmbedRequest, *, is_student: bool) -> dict:
    models = _models()
    feats = encode_student(req.features) if is_student else encode_vacancy(req.features)
    vec = models.encode(feats, _text(req, models.config["text_dim"]), is_student=is_student)
    return {"version": models.version, "embedding": vec.tolist()}


@app.post("/v1/index/upsert")
def upsert(req: UpsertRequest, x_recsys_token: str = Header(default="")) -> dict:
    """Add/refresh an entity in the live faiss index for nearline freshness."""
    _require_token(x_recsys_token)
    models = _models()
    is_student = req.kind == "student"
    feats = encode_student(req.features) if is_student else encode_vacancy(req.features)
    vec = models.encode(feats, _text(req, models.config["text_dim"]), is_student=is_student)
    models.upsert(req.entity_id, vec, is_student=is_student)
    return {"status": "indexed", "version": models.version}


@app.post("/v1/feedback")
def feedback(event: FeedbackEvent, x_recsys_token: str = Header(default="")) -> dict:
    _require_token(x_recsys_token)
    _push_nearline(event)
    return {"status": "accepted"}


@app.post("/v1/admin/retrain")
def admin_retrain(tasks: BackgroundTasks, x_recsys_token: str = Header(default="")) -> dict:
    """Scheduled retrain trigger (guarded by RECSYS_ADMIN_TOKEN)."""
    _require_token(x_recsys_token)
    from recsys.train.retrain import run as retrain_run
    tasks.add_task(retrain_run)
    return {"status": "scheduled"}


def _push_nearline(event: FeedbackEvent) -> None:
    """Best-effort push to the Redis nearline stream; never fails the request."""
    try:
        import redis  # local import keeps the hot path dependency-light
        client = redis.Redis.from_url(settings.redis_url)
        client.xadd("recsys:events", event.model_dump(), maxlen=100_000, approximate=True)
    except Exception as exc:  # noqa: BLE001 — nearline is non-critical
        logger.warning("nearline push failed: %s", exc)


@app.get("/health/live")
def live() -> dict:
    return {"status": "ok"}


@app.get("/health/ready")
def ready() -> dict:
    models = registry.current() or (registry.reload_if_changed() and registry.current())
    if not models:
        raise HTTPException(status_code=503, detail="model not loaded")
    return {"status": "ready", "version": models.version}


@app.get("/metrics")
def metrics() -> Response:
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
