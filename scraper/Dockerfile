# ── builder ─────────────────────────────────────────────────────────────────
FROM python:3.12-slim AS builder

ENV PIP_NO_CACHE_DIR=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /build

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

COPY pyproject.toml ./
COPY scraper ./scraper
RUN pip install --upgrade pip && pip install .

# ── runtime ─────────────────────────────────────────────────────────────────
FROM python:3.12-slim AS runtime

ENV PYTHONUNBUFFERED=1 PATH="/opt/venv/bin:$PATH"
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 scraper

COPY --from=builder /opt/venv /opt/venv
COPY scraper ./scraper
COPY config ./config
COPY alembic ./alembic
COPY alembic.ini ./

USER scraper
EXPOSE 9100

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fs http://localhost:9100/healthz || exit 1

# Apply migrations, then run a worker. Override the command for seed / report.
ENTRYPOINT ["scraper"]
CMD ["worker"]
