"""Smoke-тест для /health эндпоинта."""

import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://u:p@h/db")
os.environ.setdefault("JWT_SECRET_KEY", "test-secret")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


def test_health_ok() -> None:
    client = TestClient(app)
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
