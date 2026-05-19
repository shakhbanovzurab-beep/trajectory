# CyberLeninka Async Scraper

Production-grade asynchronous harvester of civil-engineering scientific articles
from [CyberLeninka](https://cyberleninka.ru/article/c/civil-engineering),
feeding a construction-industry RAG/LLM knowledge base in RAGFlow.

## Architecture

A four-stage queue-driven pipeline running on stateless async workers:

```
seed → discovery → metadata → fulltext → pdf → done
```

- **Queue** — Redis Streams + consumer groups (at-least-once, auto-reclaim).
- **State** — PostgreSQL: `articles`, `crawl_checkpoints`, `task_log`, `dedup_index`.
- **Storage** — Yandex Cloud S3 (`scientific-articles-trajectory`): PDF, fulltext,
  metadata JSON, NDJSON index shards.
- **Anti-bot** — User-Agent / header rotation, adaptive throttling, proxy pool
  (HTTP/SOCKS5), session rotation, exponential backoff, FlareSolverr fallback.
- **Observability** — Prometheus metrics + `/healthz` `/readyz`, structured JSON logs.

See [`docs`](../docs) and the package modules for detail.

## Usage

```bash
pip install -e ".[dev]"

scraper migrate                              # apply DB migrations
scraper seed --category civil-engineering    # enqueue the crawl
scraper worker                               # run a worker (scale horizontally)
scraper report                               # aggregate task_log failures
scraper compact-index                        # merge NDJSON index shards
```

Configuration layers `config/scraper.yaml` (defaults) under `.env` / `SCRAPER_*`
environment variables. See `.env.example`.

## Crash recovery

Workers are stateless and killable at any moment. On restart, discovery resumes
from the checkpoint, in-flight tasks are reclaimed from the stream's pending list,
and completed work is skipped via the dedup index — no duplicates, no gaps.

## Note on `robots.txt`

CyberLeninka's `robots.txt` disallows `/article/n/*/pdf` for non-Googlebot agents.
Articles are published under **CC BY**; this scraper preserves full attribution
metadata and applies conservative, polite rate limits by default.
