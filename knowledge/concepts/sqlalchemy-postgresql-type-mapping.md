---
title: "SQLAlchemy PostgreSQL-Specific Column Type Mapping"
aliases: [sqlalchemy-uuid-inet, postgresql-column-types, uuid-as-uuid, inet-column-type, ipv4address-coercion]
tags: [backend, database, sqlalchemy, postgresql, pydantic, debugging]
sources:
  - "daily/2026-05-01.md"
created: 2026-05-01
updated: 2026-05-01
---

# SQLAlchemy PostgreSQL-Specific Column Type Mapping

When a SQLAlchemy model declares a column as `String` or a generic type for a PostgreSQL-specific column type (such as `uuid` or `inet`), the ORM silently accepts the definition but the database driver raises a runtime 500 error on the first query that hits that column. The fix is to use the PostgreSQL dialect types from `sqlalchemy.dialects.postgresql`.

## Key Points

- UUID columns in PostgreSQL must be declared as `postgresql.UUID(as_uuid=False)`, not `String` or `UUID` — using `String` causes a 500 at runtime
- INET columns (IP address type) must be declared as `postgresql.INET`, not `String` — mismatches surface as 500 errors on endpoints that read/write those fields
- `as_uuid=False` tells SQLAlchemy to handle the value as a plain string rather than converting to/from Python's `uuid.UUID` object — simpler for endpoints that already receive UUIDs as strings
- The error is silent at model definition time; it only surfaces when a query actually executes against the mismatched column
- Discovered during side-jobs module activation — `id` and all foreign key columns in the model were typed as `String`, while the DB schema used `uuid`; the `ip` column was `String` while the DB used `inet`
- **Pydantic schema coercion:** Even with correct `postgresql.INET` column type, SQLAlchemy returns `IPv4Address` objects (not strings) — Pydantic output schemas must add a `field_validator('ip', mode='before')` to coerce `IPv4Address` → `str`

## Details

SQLAlchemy models do not validate column type compatibility against the actual database schema at definition time. The engine accepts the model, maps it, and only raises an error when a query tries to use an incompatible type adapter. This means a model with `Column(String)` over a PostgreSQL `uuid` column will appear to work during import and ORM setup, but will throw a `ProgrammingError` or adapter error as soon as any row is fetched or inserted. The error message typically references type casting or operator mismatch rather than column definition, making it non-obvious to diagnose.

The correct declarations for PostgreSQL-specific types:

```python
from sqlalchemy.dialects import postgresql

class SideJob(Base):
    id = Column(postgresql.UUID(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    employer_id = Column(postgresql.UUID(as_uuid=False), ForeignKey("employers.id"), nullable=False)
    student_id = Column(postgresql.UUID(as_uuid=False), ForeignKey("users.id"), nullable=True)
```

```python
class DigitalHandshake(Base):
    ip = Column(postgresql.INET, nullable=True)
```

The `as_uuid=False` parameter is a deliberate choice: with `as_uuid=True`, SQLAlchemy automatically converts UUID strings to Python `uuid.UUID` objects on fetch and back to strings on insert. This is convenient but requires that all application code handles `uuid.UUID` objects rather than strings. Since Trajectory endpoints receive and return UUIDs as plain strings (from JSON serialization), `as_uuid=False` avoids the conversion overhead and keeps the data flow consistent.

The pattern of using `String` for UUID/INET columns is a common mistake when models are written by hand without consulting the DB schema, or when copying a model from a generic database adapter and forgetting to apply PostgreSQL-specific types. A systematic audit of all models should be run whenever a new model is introduced: check every column that maps to a PostgreSQL-specific type (`uuid`, `inet`, `cidr`, `macaddr`, `tsrange`, etc.) and ensure the corresponding SQLAlchemy type is from `sqlalchemy.dialects.postgresql`.

## Pydantic Output Schema Coercion for INET

A second, subtler issue arises even after the SQLAlchemy column type is correctly declared as `postgresql.INET`. When SQLAlchemy fetches a row containing an INET column, the Python type returned is `IPv4Address` (from the `ipaddress` module), not a plain `str`. If a Pydantic response model declares the field as `str | None`, Pydantic v2 will raise a validation error because `IPv4Address` is not a string.

The fix is a `field_validator` in the Pydantic output schema:

```python
from pydantic import field_validator

class HandshakeOut(BaseModel):
    ip: str | None = None

    @field_validator('ip', mode='before')
    @classmethod
    def coerce_ip_to_str(cls, v):
        if v is None:
            return None
        return str(v)
```

The `mode='before'` is essential — it runs the validator on the raw value before Pydantic attempts type validation, so `IPv4Address('192.168.1.1')` is converted to `"192.168.1.1"` before the `str` type check occurs. This pattern applies to any INET, CIDR, or MACADDR column whose value may surface as an `ipaddress` module type at the Python layer.

## Related Concepts

- [[concepts/deployment-env-propagation]] — Runtime 500 errors from type mismatches present as the same symptom (500 Internal Server Error) as deployment failures; both require server-side log inspection to diagnose the specific cause
- [[concepts/trajectory-security-audit]] — Input validation at system boundaries; correct column types are part of the schema contract
- [[concepts/side-jobs-module]] — The feature where UUID and INET type mismatches were discovered and fixed
- [[concepts/nep-digital-signature]] — The НЭП implementation discovered the IPv4Address Pydantic coercion issue when the handshake endpoint returned 500 on read

## Sources

- [[daily/2026-05-01.md]] — Session (15:38): Side-jobs module returned 500 on `/side-jobs` (UUID columns typed as `String`) and on `/handshake` (`ip` column typed as `String` against PostgreSQL `inet`); fixed with `postgresql.UUID(as_uuid=False)` and `postgresql.INET`
- [[daily/2026-05-01.md]] — Session (18:17): Handshakes endpoint returned 500 — SQLAlchemy `INET` column returned `IPv4Address` object; `HandshakeOut.ip` was typed `str | None`; fixed with `field_validator('ip', mode='before')` coercing to `str`
