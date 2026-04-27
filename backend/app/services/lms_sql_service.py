"""SQL sandbox for LMS sql_task steps.

Runs a student-authored SELECT against a dedicated read-only account
(`LMS_STUDENT_DATABASE_URL`). Each query runs inside a READ ONLY
transaction with a statement timeout; writes, DDL, and long queries are
blocked at the database level — the application layer only enforces
row/column caps to keep payloads small.
"""

from __future__ import annotations

import logging
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.config import settings

logger = logging.getLogger(__name__)

_engine: AsyncEngine | None = None

_STATEMENT_TIMEOUT_MS = 5_000
_MAX_ROWS = 500
_MAX_CHARS_PER_CELL = 2_000


def _get_engine() -> AsyncEngine:
    global _engine
    if _engine is not None:
        return _engine
    url = settings.lms_student_database_url
    if not url:
        raise HTTPException(
            status_code=503,
            detail="SQL-среда не настроена (LMS_STUDENT_DATABASE_URL)",
        )
    _engine = create_async_engine(
        url,
        pool_size=3, max_overflow=5,
        pool_pre_ping=True, pool_recycle=300,
        pool_timeout=5,
    )
    return _engine


def _coerce(value: Any) -> Any:
    if value is None or isinstance(value, (int, float, bool, str)):
        if isinstance(value, str) and len(value) > _MAX_CHARS_PER_CELL:
            return value[:_MAX_CHARS_PER_CELL] + "…"
        return value
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, (bytes, bytearray, memoryview)):
        return f"<{len(bytes(value))} bytes>"
    if isinstance(value, (list, tuple, set, frozenset)):
        return [_coerce(v) for v in value]
    if isinstance(value, dict):
        return {str(k): _coerce(v) for k, v in value.items()}
    s = str(value)
    if len(s) > _MAX_CHARS_PER_CELL:
        return s[:_MAX_CHARS_PER_CELL] + "…"
    return s


async def run_student_sql(query: str) -> dict[str, Any]:
    """Run a read-only query and return {columns, rows, row_count, truncated}."""
    engine = _get_engine()
    cleaned = (query or "").strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Пустой SQL-запрос")
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SET TRANSACTION READ ONLY"))
            await conn.execute(
                text(f"SET LOCAL statement_timeout = {_STATEMENT_TIMEOUT_MS}"),
            )
            result = await conn.execute(text(cleaned))
            if not result.returns_rows:
                return {
                    "columns": [], "rows": [], "row_count": result.rowcount or 0,
                    "truncated": False, "message": "Запрос выполнен (строки не вернулись)",
                }
            columns = list(result.keys())
            raw_rows = result.fetchmany(_MAX_ROWS + 1)
            truncated = len(raw_rows) > _MAX_ROWS
            rows = [
                [_coerce(v) for v in row]
                for row in raw_rows[:_MAX_ROWS]
            ]
            return {
                "columns": columns,
                "rows": rows,
                "row_count": len(rows),
                "truncated": truncated,
            }
    except DBAPIError as exc:
        message = _extract_pg_message(exc)
        raise HTTPException(status_code=400, detail=f"SQL-ошибка: {message}") from exc
    except SQLAlchemyError as exc:
        logger.warning("LMS SQL sandbox error: %s", exc)
        raise HTTPException(status_code=500, detail="Ошибка SQL-среды") from exc


def _extract_pg_message(exc: DBAPIError) -> str:
    orig = getattr(exc, "orig", None)
    if orig is None:
        return str(exc)[:500]
    msg = getattr(orig, "message", None) or str(orig)
    return str(msg)[:500]


def _normalize_row(row: list[Any] | tuple[Any, ...]) -> tuple[Any, ...]:
    return tuple(_coerce(v) for v in row)


def grade_sql_result(
    actual: dict[str, Any], expected: dict[str, Any],
) -> dict[str, Any]:
    """Compare actual result to expected. `expected.rows` is a list of lists;
    if `expected.ordered` is false, compare as sets."""
    exp_rows_raw = expected.get("rows") or []
    if not isinstance(exp_rows_raw, list):
        return {"passed": False, "reason": "Некорректный эталон"}
    ordered = bool(expected.get("ordered", True))
    act_rows = [_normalize_row(r) for r in actual.get("rows", [])]
    exp_rows = [_normalize_row(r) for r in exp_rows_raw]
    if ordered:
        passed = act_rows == exp_rows
    else:
        passed = sorted(map(repr, act_rows)) == sorted(map(repr, exp_rows))
    return {
        "passed": passed,
        "reason": None if passed else (
            f"Ожидалось {len(exp_rows)} строк, получили {len(act_rows)}"
            if len(act_rows) != len(exp_rows)
            else "Значения не совпадают с ожидаемым результатом"
        ),
    }


_SCHEMA_CACHE_KEY = "lms:sql:schema:v1"
_SCHEMA_CACHE_TTL = 300
_SCHEMA_EXCLUDE = {"pg_catalog", "information_schema"}


async def _query_schema_rows() -> list[tuple[str, str, str, str]]:
    engine = _get_engine()
    async with engine.connect() as conn:
        await conn.execute(text("SET TRANSACTION READ ONLY"))
        result = await conn.execute(text(
            "SELECT table_schema, table_name, column_name, data_type "
            "FROM information_schema.columns "
            "WHERE table_schema NOT IN ('pg_catalog', 'information_schema') "
            "ORDER BY table_schema, table_name, ordinal_position",
        ))
        return [(r[0], r[1], r[2], r[3]) for r in result.fetchall()]


def _group_schema(rows: list[tuple[str, str, str, str]]) -> list[dict[str, Any]]:
    schemas: dict[str, dict[str, list[dict[str, str]]]] = {}
    for schema, table, col, dtype in rows:
        if schema in _SCHEMA_EXCLUDE:
            continue
        schemas.setdefault(schema, {}).setdefault(table, []).append(
            {"name": col, "type": str(dtype)},
        )
    out: list[dict[str, Any]] = []
    for schema_name in sorted(schemas):
        tables = [
            {"name": t, "columns": schemas[schema_name][t]}
            for t in sorted(schemas[schema_name])
        ]
        out.append({"name": schema_name, "tables": tables})
    return out


async def introspect_schema() -> list[dict[str, Any]]:
    """Return {schemas: [{name, tables: [{name, columns: [{name, type}]}]}]}
    for Monaco SQL autocomplete. Cached in Redis for 5 minutes."""
    from app.services.cache_service import cache_get, cache_set

    cached = await cache_get(_SCHEMA_CACHE_KEY)
    if isinstance(cached, list):
        return cached
    try:
        rows = await _query_schema_rows()
    except DBAPIError as exc:
        logger.warning("Schema introspection failed: %s", exc)
        return []
    schemas = _group_schema(rows)
    await cache_set(_SCHEMA_CACHE_KEY, schemas, ttl=_SCHEMA_CACHE_TTL)
    return schemas
