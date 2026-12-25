---
date: 2026-12-25
mode: repo
status: draft
decided: null
---

# Целевая архитектура платформы «Траектория»

## Context

Существующая система (Architecture 0, коммит `1a8c902`, рабочее дерево изменено) — FastAPI-монолит на одном хосте с layer-first структурой (`api/`, `services/`, `models/`, `schemas/`), единым Vite SPA (кабинет + публичные страницы + landing), управляемым PostgreSQL с pgvector, общим Valkey `db 0` (кеш + ARQ + WS pub/sub + OAuth/reset + rate-limit календаря + LMS list + LiveKit), двумя планировщиками (APScheduler и ARQ cron), внешним RAGFlow для `scraper` и прямыми вызовами DeepSeek/OpenAI из API.

Ограничения и целевые требования зафиксированы в `AGENTS.md` и `.claude/CLAUDE.md`:
- стек: Python 3.14, FastAPI, Pydantic v2, SQLAlchemy 2 async, Alembic, uv, HTTPX, import-linter; React 19.3 + Vite (`frontend/`) и Next.js (`site/`); PostgreSQL, Qdrant, Valkey, S3; TaskIQ; OpenRouter, LangGraph, MCP; structlog, OpenTelemetry, Prometheus, Loki, Tempo, Grafana;
- **Redis полностью заменяется Valkey** во всех компонентах и сценариях; LRU-кеш Valkey — в отдельном контейнере/инстансе;
- **Qdrant — единственная векторная БД**; RAGFlow и pgvector/LightRAG-хранилище выводятся из контура;
- AI-агент **Leo отсутствует**;
- frontend разделён на **два независимых приложения**: Next.js (`site/`) — маркетинг, лендинги, SEO и публичные страницы; React + Vite (`frontend/`) — личный кабинет, dashboard и вся функциональность платформы;
- Feature-First + Vertical Slice + Clean Architecture — единственная допустимая архитектура (AGENTS.md §8); лимиты 300/200 строк (AGENTS.md §10).

Продовых метрик в репозитории нет: envelope ниже — явно помеченные допущения (`assumed`).

## Investigation evidence and open questions

### Evidence

| ID | Утверждение | Источники | Ограничения |
|----|-------------|-----------|-------------|
| `ev-doc-agents` | AGENTS.md/CLAUDE.md фиксируют целевой стек, Valkey-only, Qdrant-only, TaskIQ, AI Gateway без Leo, два независимых фронтенда | `AGENTS.md`, `.claude/CLAUDE.md` | Документ задаёт требования, но не доказывает реализацию |
| `ev-arch-compose` | Single-host стек: backend 2GB с torch + sentence-transformers, 2 uvicorn-воркера, `worker.py` APScheduler, `arq-worker`, opt-in `recsys` 2GB, Nginx, LiveKit/Coturn; Qdrant/Redis-сервисов нет | `docker-compose.yml`, `backend/Dockerfile`, `backend/worker.py`, `backend/app/workers/arq_worker.py` | Статический анализ; потребление не измерялось |
| `ev-state-valkey` | Valkey `db 0` делят кеш/ARQ/WS pub/sub/OAuth/reset/календарь/LMS list/LiveKit; `slowapi` и WS-лимиты in-memory; memory fallback в `cache_service`; клиенты — redis-py | `cache_service.py`, `ws.py`, `queue.py`, `rate_limit.py`, `ws_rate_limit.py`, `livekit.yaml`, `config.py` | Реальные настройки managed Valkey не проверялись |
| `ev-vectors` | pgvector 384d без найденных HNSW/IVFFlat; LightRAG хранит индекс в `/data/rag` на общем volume; scraper пишет S3/PG и внешний RAGFlow; Qdrant в коде отсутствует | `embedding_service.py`, `rag_service.py`, модели `user/vacancy/shop`, `db_init.py`, `scraper/README.md`, `scraper/config.py` | Поиск индексов grep по backend/app и alembic; ручные индексы не проверялись |
| `ev-frontend` | Единый Vite SPA содержит публичные маршруты, landing/legal и кабинет/админку; Next.js `site/` отсутствует | `frontend/src/App.tsx`, `frontend/package.json`, `frontend/package-lock.json`, `nginx/nginx.conf` | SEO/CWV не измерялись |
| `ev-llm-debt` | 15 файлов напрямую вызывают DeepSeek/OpenAI без AI Gateway/таймаутов/квот; README, название API и корневой `openapi.json` не соответствуют платформе | `README.md`, `openapi.json`, `main.py`, `ai_proxy.py`, `chat_service.py`, `trajectory_service.py` | Не проверялись дефолтные таймауты SDK и продовые инциденты |

### Open questions / unknowns

- `u-prod-load` (open): фактические RPS, concurrent WS, размеры БД/S3, SLA и RPO/RTO в продакшене.
- `u-restore-drill` (open): фактический RTO/PITR PostgreSQL при учебном восстановлении.
- `u-qdrant-recall` (open): recall/p95 поиска после переноса pgvector/LightRAG в Qdrant на реальных данных.

### Questions answered

- `q-valkey-target`: Valkey — RESP-совместимый; топология разделяет `valkey-cache` (отдельный контейнер, allkeys-lru, без персистентности) и `valkey-state` (noeviction, AOF everysec, HA; очереди TaskIQ, locks, rate limits, OAuth/reset, WS pub/sub, отдельный DB для LiveKit). Клиенты — `valkey-py`/`VALKEY_URL`; `slowapi`/WS-лимиты переводятся в Valkey; in-memory fallback для корректностного state удаляется.
- `q-qdrant-only`: PostgreSQL/S3 — source of truth; Qdrant — derived rebuildable индекс (`vacancies`, `students`, `shop_products`, `knowledge_documents`, `channel_messages`). Backfill из pgvector/LightRAG + shadow-сравнение; scraper → S3/PG → TaskIQ knowledge-ingest → Qdrant; RAGFlow/pgvector/LightRAG выводятся.
- `q-frontend-split`: Next.js `site/` получает публичные/SEO-маршруты и landing с SSR/ISR/SSG; React+Vite `frontend/` остаётся SPA/PWA кабинетом. Отдельные домены (`x-trajectory.ru` и `app.x-trajectory.ru`), Nginx-роутинг, сборка, CI/CD и версионируемый контракт OpenAPI.
- `q-leo-removal`: Leo удалён из AGENTS.md/CLAUDE.md и не входит в целевую архитектуру; AI-функции работают через AI Gateway (OpenRouter + DeepSeek/OpenAI адаптеры, LangGraph workflows, MCP tools).

### Checks

- `c-structural` (pass): `design.json` распарсен, все edge/flow ссылки валидны, `render_report.py` завершился успешно; это структурная проверка, не семантическая истина.
- `c-semantic` (pass): компоненты/проблемы сверены с compose, Dockerfile, cache_service, ws, rag_service, scraper, frontend routes; ограничения зафиксированы в evidence.
- `c-browser` (unknown): headless-сессия без браузерного инструмента; HTML отрендерен, но `report-diagnostics` не снимались.

## Architectural debt

Проверенные категории: `boundaries`, `data-ownership`, `coupling`, `dependency-contracts`, `failure-containment`, `over-engineering`, `obsolescence`.
Не проверено до конца: продовая нагрузка/SLO/RPO-RTO (нет метрик), restore drill PostgreSQL (скрипт есть, результат не зафиксирован).

### boundaries

- Монолит нарезан по техническим слоям `api/`, `services/`, `models/`, `schemas/`, а не по вертикальным фичам; AGENTS.md §8 требует Feature-First + Vertical Slice + Clean Architecture (`dbt-wrong-cuts--api`, blocking).
- Публичные SEO-страницы, landing и кабинет находятся в одном SPA-бандле; Next.js `site/` отсутствует (`dbt-wrong-cuts--web-spa`, medium).

### data-ownership

- API пишет в PostgreSQL и отдельно в Valkey/очередь без transactional outbox (`dbt-dual-write--api-valkey-shared`, blocking).
- API и `worker.py` одновременно выполняют `db_startup` DDL в обход Alembic (`dbt-two-writers--api-worker-sched`, blocking).
- LightRAG-индекс хранится в локальных файлах `/data/rag` без durable курсора и горизонтального доступа (`dbt-derived-without-source--lightrag-local`, medium).

### dependency-contracts

- ARQ-очередь и LMS-list (`LPUSH/RPOP` + polling) без DLQ и явного ack/backlog-контракта (`dbt-unbounded-backlog--arq-worker-valkey-shared`, medium).
- Прямые вызовы LLM из API без единого таймаута, retry-бюджета и breaker (`dbt-no-deadline--api-llm-ext`, blocking).

### failure-containment

- API-процесс совмещает HTTP, WS, эмбеддинги, rate limits и LLM в одном 2GB пуле (`dbt-no-bulkhead--api`, blocking).
- Бэкап PostgreSQL есть, но восстановление и PITR не проверены (`dbt-untested-recovery--postgres`, high).
- События, просмотры, сообщения и токен-логи растут без ретеншена и партиционирования (`dbt-no-steady-state--postgres`, medium).

### obsolescence

- Python 3.12, ARQ+APScheduler и Redis-терминология не соответствуют AGENTS.md (3.14/TaskIQ/Valkey) (`dbt-technological-gap--api-arq-worker-valkey-shared-worker-sched`, medium).
- README, название API и корневой `openapi.json` описывают Data Science/чужой контракт (`dbt-stale-reference-model--api`, low).

## Requirements

### Functional (core)

- FR-1: AI Career Navigator — персональные карьерные траектории (skill graph, версии, XP).
- FR-2: AI Matching System — двустороннее сопоставление студентов и вакансий/стажировок через recsys с fallback.
- FR-3: AI Knowledge Assistant — RAG по ГОСТ/СП/СНиП, научным статьям и учебной литературе в Qdrant с цитированием источников.
- FR-4: Competency Assessment — оценка и развитие строительных компетенций, skill gap и сопоставление с требованиями работодателей.
- FR-5: Digital Portfolio — образование, навыки, проекты, достижения, результаты оценки компетенций.
- FR-6: Internship & Recruitment — вакансии/стажировки, отклики, подбор кандидатов, сопровождение трудоустройства.
- FR-7: Analytics — мониторинг развития компетенций, карьерных траекторий, востребованности и эффективности программ.
- FR-8: Существующие продукты: каналы/чаты/DM, LMS, магазин, side jobs, платежи, календарь/конференции, LiveKit-видео, админка.
- FR-9: Два независимых frontend-приложения: Next.js `site/` и React+Vite `frontend/`.
- FR-10: Valkey вместо Redis во всех сценариях.
- FR-11: Qdrant — единственная векторная БД (без pgvector, LightRAG-файлов и RAGFlow).

### Non-functional

- NFR-1 reliability: ни одна подтверждённая бизнес-запись не теряется; PostgreSQL — единственный source of truth; цель RPO ≤15 мин (PITR), RTO ≤2 ч (assumed, проверить restore drill).
- NFR-2 faultTolerance: недоступность Valkey-кеша деградирует к PostgreSQL; Qdrant/recsys/LLM — fallback/202-async; падение одного API-узла не роняет сервис (≥2 реплики за LB).
- NFR-3 performance: p95 API <300 мс (без LLM/стримов), кеш-хит <20 мс, рекомендации p95 <500 мс, WS-событие p95 <2 с; публичные SEO-страницы из SSR/ISR.
- NFR-4 scalability: 100k MAU / ~23 avg RPS / ~116 peak RPS / 5k concurrent WS горизонтальным масштабированием stateless API и пулов TaskIQ.
- NFR-5 consistency: PostgreSQL ACID для денег/заявок/траекторий; Qdrant и кеш — derived с ограниченной свежестью; никаких dual-write — только transactional outbox.
- NFR-6 operability: сквозная трассировка API → TaskIQ → LLM/Qdrant/PostgreSQL, RED/USE-дашборды, SLO-алерты; CI-проверки.

### Top-3 priorities (assumed)

`reliability`, `evolvability`, `scalability`.

Reliability: платежи, отклики, стажировки, портфолио и траектории — авторитетные данные, текущий single-host и смешанный Valkey создают потери/недоступность. Evolvability: AGENTS.md требует Vertical Slice/Clean Architecture, а layer-first монолит и legacy замедляют изменения. Scalability: 100k MAU / 116 peak RPS / 5k WS достижимы лёгкими репликами API и пулами воркеров при выносе torch/эмбеддингов и разделении Valkey.

### Out of scope

Замена PostgreSQL/FastAPI/SQLAlchemy/Alembic/React/Vite/S3/LiveKit без измеренного драйвера; микросервисное дробление каждого домена и шардирование PostgreSQL до исчерпания первичного узла; Kafka; мультирегиональность; переписывание кабинета на Next.js.

### Conflicts accepted

- AGENTS.md §8 (Vertical Slice) vs текущий layer-first → `features/` + `shared/` + import-linter.
- AGENTS.md стек (3.14/TaskIQ/Qdrant/Valkey/OTel/Next.js site/) vs фактический (3.12/ARQ+APScheduler/pgvector+LightRAG+RAGFlow/redis-py/Valkey db0/Sentry+Prometheus/нет Next.js) → поэтапное выравнивание.
- Qdrant-only vs pgvector 384d + LightRAG 1536d + RAGFlow → Qdrant derived, shadow-сравнение, затем удаление старых контуров.
- Valkey-only vs `db 0` + in-memory лимиты/fallback → два Valkey-инстанса (cache LRU / state noeviction), `valkey-py`, лимиты в Valkey.
- Два фронтенда vs единый SPA → Next.js `site/` + React+Vite `frontend/`, отдельные домены/деплои/CI.
- Нет продовых метрик → Phase 0: замер, SLO/RPO/RTO, учебное восстановление.

## Core entities and invariants

- **User**: id уникален и неизменяем; роль/права проверяются на каждом запросе; PII доступна только владельцу/уполномоченным ролям.
- **Vacancy**: принадлежит одному работодателю; архивная вакансия не появляется в активной выдаче/рекомендациях; статус меняет только владелец/админ.
- **Application**: нет дублей заявки студента на вакансию/период (idempotency key); переходы статусов только из разрешённых состояний.
- **Payment**: каждое списание в append-only ledger; внешний webhook идемпотентен по `provider_event_id`; сумма/валюта неизменяемы после подтверждения.
- **StudentTrajectory**: версия неизменяема после сохранения; PATCH сохраняет освоенные узлы/XP; AI-генерация не перезаписывает подтверждённые пользователем данные.
- **Message**: порядок определяет id/время; удалённое не возвращается; доставка идемпотентна по `client_message_id`.
- **KnowledgeDocument**: каждый чанк ссылается на источник/версию; ответ ассистента обязан содержать ссылки или отказ; удаление/обновление документа переиндексирует чанки.
- **OutboxEvent**: пишется в транзакции с доменным изменением; обрабатывается at-least-once идемпотентно; не удаляется до подтверждения/истечения retention.

## Data and consistency model

- **PostgreSQL** — единственный source of truth для бизнес-сущностей; **S3** — source of truth для файлов/документов/моделей.
- **Qdrant** — derived rebuildable индекс; у каждой коллекции есть владелец-пайплайн, checkpoint/cursor и процедура полной переиндексации; свежесть ≤60 с (цель).
- **Valkey-CACHE** — только кеш (read models), не source of truth; при недоступности чтение из PostgreSQL.
- **Valkey-STATE** — очереди TaskIQ, блокировки, rate limits, OAuth/reset, WS pub/sub, координация LiveKit; бизнес-данные не хранит; `noeviction`, AOF everysec, HA.
- **Transactional outbox** — единственная связь коммита PostgreSQL с async-работой; dual-write запрещён.
- Конфликты: single-writer через API/БД; версионирование траекторий и документов; идемпотентные ключи для повторов; optimistic/updated_at для конкурентных правок.

## Database schemas

- **users** (PostgreSQL, authoritative): `id`, `email` (unique), `role`, `profile_json`, `created_at`; индексы `unique(email)`, `(role)`, `(created_at)`; pgvector-колонка удаляется после Qdrant.
- **vacancies** (PostgreSQL, authoritative): `id`, `employer_id → users.id`, `title`, `direction`, `skills JSONB`, `archived`, `published_at`; индексы `(archived, published_at DESC)`, `(direction)`, GIN(`skills`); вектор — в Qdrant.
- **applications** (PostgreSQL, authoritative): `id`, `student_id`, `vacancy_id`, `status`, `idempotency_key`; `unique(student_id, vacancy_id)`, `(status, created_at)`; state machine.
- **payments_ledger** (PostgreSQL, authoritative append-only): `id`, `payment_id`, `provider_event_id` (unique), `amount_minor`, `currency`, `direction`; исправления только корректирующими записями.
- **messages** (PostgreSQL, partitioned by `created_at`, authoritative): `id`, `conversation_id`, `sender_id`, `body`, `client_message_id`; `(conversation_id, id DESC)`, `unique(sender_id, client_message_id)`; retention/архив.
- **outbox_events** (PostgreSQL, authoritative): `id bigserial`, `event_type`, `aggregate_id`, `payload JSONB`, `idempotency_key` (unique), `created_at`, `published_at`; индекс `(published_at, id)`; retention 7 дней после публикации.
- **Qdrant `vacancies` / `knowledge_documents` / `students` / `shop_products` / `channel_messages`** (derived, rebuildable): point id + vector float[1536] + payload-фильтры (`vacancy_id`, `direction`, `archived`; `document_id`, `doc_type`, `source`, `section`, `url`, `index_version`); HNSW + payload-индексы; переиндексация из PostgreSQL/S3 по checkpoint.
- **Valkey-CACHE** (`traj:cache:*:vN`): JSON/string + TTL+jitter; allkeys-lru; single-flight; не source of truth.
- **Valkey-STATE**: TaskIQ streams/queues (`traj:queue:*`), locks (`NX PX`), sliding-window counters, OAuth/reset nonces, pub/sub (`ws:user:*`, `ws:channel:*`); noeviction, AOF everysec, HA; LiveKit — отдельный logical DB.

## System interfaces

- **Public read API для Next.js `site/`**: HTTPS `GET /api/public/*`; eventual через ISR revalidation ≤60 с; REST, cursor pagination; rate limit по IP в Valkey; deadline 800 мс API / 2 с SSR; retry 1× jitter на 5xx в Next.js; stale ISR при недоступности API.
- **Cabinet REST API**: HTTPS `/api/*` + JWT Bearer/refresh; read-your-writes через PostgreSQL primary; `Idempotency-Key` для POST (scope user+operation, retention 24 ч); REST + command endpoints; p95 <300 мс (без LLM); 429 + Retry-After; OpenAPI 3.x, additive changes; 202 + operation resource для длительных AI-операций.
- **Realtime WebSocket**: WSS `/api/ws`; at-least-once после коммита в PostgreSQL; порядок per conversation; `client_message_id`; аутентификация первым сообщением; доставка p95 <2 с; heartbeat 30 с; reconnect с jitter и курсором `since_id`; лимиты handshake/сообщений в Valkey; медленный клиент отключается.
- **AI-операция**: `POST /api/ai/*` → 202 operation resource; GET status/SSE; LangGraph workflows; `Idempotency-Key`/`operation_id`; AI Gateway (OpenRouter/DeepSeek/OpenAI) с таймаутом шага 45 с, общим ≤300 с, retry 1–2 jitter + fallback, квотами в Valkey-state; статусы `PENDING | SUCCEEDED | FAILED | CANCELLED`; `UNKNOWN` только у клиента при таймауте; ответы RAG с цитатами или отказом.
- **Payment/webhook receiver**: verify → запись `provider_event_id` + outbox в одной транзакции → ACK ≤5 с → async-обработка ≤60 с; повтор webhook возвращает сохранённый результат; 5xx при временной ошибке → провайдер ретраит; reconciliation по provider id.
- **TaskIQ job contract**: Valkey-STATE broker; JSON envelope с version; at-least-once; `idempotency_key`/`job_id`; visibility timeout > p99 задачи (300 с) + heartbeat; TaskIQ worker — единственный владелец retry (3 попытки exp backoff+jitter → DLQ); bounded queues + oldest-job age алерт.

## Estimates

**Все числа — `assumed`, пока не подтверждены замером; проверены расчётом.**

| Metric | Value | Derivation |
|---|---|---|
| average API RPS | ~23 RPS | 100 000 MAU × 20 req/day ÷ 86 400 = 23.1 |
| peak API RPS | ~116 RPS | 23.1 × 5 = 115.7; 80/20 → ~93 read / ~23 write RPS |
| DB connections max (current) | до 120 | pool 10 + overflow 20 = 30/процесс × (2 uvicorn + worker + arq-worker) |
| chat message storage | 250k msg/day; ~87 GB/год | 5 000 × 50 × 1 KB = 0.238 GB/day × 365 |
| WebSocket memory | ~244 MB на 5k | 5 000 × 50 KB |
| Qdrant raw vectors | ~6 GB на 1 млн 1536d | 1 000 000 × 1536 × 4 B; с HNSW ~10–12 GB RAM |
| PostgreSQL ceiling | ~1k QPS; peak ~116 RPS | калибровка scaling-evolution; read-replica при CPU >70% / read QPS >~1k |
| LiveKit capacity | 50–100 комнат/нода; вторая нода при 60–70% | `docs/livekit-multinode.md` |
| Valkey cache node | ~100k–1M QPS; hot set десятки–сотни MB | калибровка caching/scaling |

## Candidates

### current — Текущий layer-first монолит на одном хосте

- **Thesis:** Architecture 0 — layer-first FastAPI-монолит, единый Vite SPA, общий Valkey db0, pgvector+LightRAG+RAGFlow, ARQ+APScheduler, single-host Nginx/LiveKit/Coturn.
- **Components:** web-spa, nginx, api, postgres, valkey-shared, s3, lightrag-local, llm-ext, recsys, worker-sched, arq-worker, scraper, livekit.
- **Ratings:** deployability 2, elasticity 2, evolvability 1, faultTolerance 1, modularity 1, cost 4, performance 2, reliability 2, scalability 2, simplicity 3, testability 2.
- **Pros:** минимум инфраструктуры, одна кодовая база, быстрые встроенные транзакции.
- **Cons:** single-host SPOF, shared Valkey db0, тяжёлый API-образ, синхронные LLM, layer-first связность, нет Qdrant/RAG-ассистента, единый SPA для SEO и кабинета.

### a — Модульный монолит с Vertical Slice, Valkey split, Qdrant-only, TaskIQ/outbox и split frontend

- **Thesis:** целевой кандидат: модульный монолит по вертикальным фичам (FastAPI, один деплой) + отдельные runtime-сервисы recsys/scraper/LiveKit; Valkey cache/state; Qdrant — единственная векторная БД; TaskIQ+transactional outbox; два независимых фронтенда (Next.js `site/` и React+Vite `frontend/`); AI Gateway без Leo.
- **Components:** site-web, cabinet-web, nginx, api, ai-gateway, llm-ext, postgres, qdrant, valkey-cache, valkey-state, s3, recsys, outbox-relay, taskiq-scheduler, taskiq-workers, livekit, scraper, monitoring.
- **Ratings:** deployability 4, elasticity 4, evolvability 4, faultTolerance 4, modularity 4, cost 3, performance 4, reliability 4, scalability 4, simplicity 3, testability 4.
- **Pros:** сохраняет обоснованный стек AGENTS.md; Valkey split устраняет вытеснение state; Qdrant-derived индекс перестраиваем; outbox/TaskIQ убирают dual-write и два планировщика; два фронтенда дают SEO/SSR и независимый релиз кабинета; AI Gateway централизует LLM-контроль.
- **Cons:** больше движущихся частей и требований к эксплуатации; миграция на несколько релизов; Qdrant/LLM/Valkey-state — новые внешние зависимости; нужна дисциплина import-linter.
- **Migration:** cost **L** — Phase 1 Valkey-only; Phase 2 Qdrant-only backfill+shadow; Phase 3 TaskIQ/outbox/Vertical Slice; Phase 4 frontend split; Phase 5 OTel/HA. Обратимость: Valkey/TaskIQ обратимы до удаления старого state; удаление pgvector/LightRAG после shadow-сравнения необратимо для кода, но данные восстанавливаются из PostgreSQL/S3; frontend split сохраняет redirects/SEO; двойное чтение pgvector+Qdrant на время миграции.

## Comparison and recommendation

Рекомендован **вариант `a`**.

1. **Reliability:** peak ~116 RPS / 5k WS не требуют шардирования, но требуют убрать dual-write и single-host SPOF: PostgreSQL остаётся единственным source of truth, outbox+TaskIQ дают at-least-once с идемпотентностью, Valkey split исключает вытеснение queue/OAuth state LRU-кешем (estimate: DB connections max 120; invariant: acknowledged business write not lost).
2. **Evolvability:** AGENTS.md §8 запрещает layer-first; модульный монолит с `features/`+`shared/` и import-linter даёт границы фич без сетевой цены микросервисов, а Next.js `site/` и React+Vite `frontend/` разделяют SEO-публикации и кабинет (принцип service-decomposition: modular monolith — дефолт до реального драйвера независимого деплоя).
3. **Scalability:** ~23 avg / ~116 peak RPS и 5k WS укладываются в 2–4 лёгкие API-реплики и пулы TaskIQ при выносе torch/эмбеддингов из API (сейчас ~700 MB/воркер при 2 GB контейнере); Qdrant на 1 млн 1536d векторов ≈6 GB raw / ~10–12 GB RAM — одна нода до порога 5–10 млн.
4. **Valkey-only и Qdrant-only** следуют AGENTS.md и устраняют три конкурирующих контура (pgvector 384d, LightRAG 1536d, RAGFlow) и Redis-имена; оба derived/rebuildable от PostgreSQL/S3, поэтому не становятся новым source of truth.
5. **Frontend split** решает SEO/ISR и независимый релиз публичных страниц, сохраняя существующий SPA-кабинет без переписывания (least-worst trade-off: два пайплайна вместо переписывания всего UI на Next.js).

## Critical deep dives

### 1. Valkey split: cache (LRU, отдельный контейнер) и state (noeviction, AOF/HA)

- **Pressure:** Valkey `db 0` делят кеш, ARQ-очередь, WS pub/sub, OAuth/reset, rate limits, LMS-очередь и LiveKit; единая eviction-политика может вытеснить задачи/state или уронить кеш; in-memory fallback и `slowapi` без `storage_uri` ломают корректность между воркерами.
- **Decision:** два управляемых Valkey-инстанса: `valkey-cache` (отдельный контейнер/инстанс, allkeys-lru, без персистентности) и `valkey-state` (noeviction, AOF everysec, HA; отдельный logical DB для LiveKit). Все клиенты — `valkey-py`/`VALKEY_URL`; `slowapi` и WS-лимиты в Valkey; корректностные in-memory fallback удаляются.
- **Alternatives:** единый Valkey db0 (проще, но риск взаимного вытеснения/потери state); оставить Redis (нарушает требование и не даёт преимуществ при RESP-совместимости).
- **Failure mode:** cache LRU вытесняет ключи ARQ/state или падение state-инстанса останавливает очереди/WS; API-чтения при этом деградируют к PostgreSQL, а не падают.
- **Evidence:** estimate row Valkey ceiling; invariant «Valkey не хранит бизнес-данные»; `cache_service.py`, `api/ws.py`, `workers/queue.py`, `livekit/livekit.yaml`, `utils/rate_limit.py`.

### 2. Qdrant — единственная векторная БД, derived от PostgreSQL/S3

- **Pressure:** pgvector 384d без найденных HNSW/IVFFlat, LightRAG 1536d в локальных файлах `/data/rag` на общем volume, scraper пишет во внешний RAGFlow; три несогласованных контура и нет RAG по ГОСТ/СП/СНиП с цитированием.
- **Decision:** Qdrant как единственная векторная БД (`vacancies`, `students`, `shop_products`, `knowledge_documents`, `channel_messages`); PostgreSQL/S3 — source of truth; Qdrant обновляется через outbox/Streams → TaskIQ embeddings/knowledge-ingest с курсором/версией коллекции; scraper → S3/PG → Qdrant, RAGFlow исключён; pgvector/LightRAG выводятся после backfill и shadow-сравнения.
- **Alternatives:** оставить pgvector+LightRAG и добавить Qdrant только для RAG (2–3 vector-хранилища, расхождение эмбеддингов); оставить RAGFlow (не в стеке, не связан с API, дублирует Qdrant); переписать retrieval на pgvector+HNSW (не выполняет Qdrant-only и не решает LightRAG-файлы).
- **Failure mode:** Qdrant недоступен или индекс отстал после сбоя ingestion → поиск/рекомендации деградируют к контентному/fallback-скорингу, догоняющая индексация продолжает с checkpoint; при неверном recall — откат на shadow-чтение до переключения.
- **Evidence:** estimate row Qdrant raw vectors; invariant «Qdrant derived/rebuildable»; `embedding_service.py` (384d), `rag_service.py`, `scraper/README.md` (RAGFlow).

### 3. TaskIQ + transactional outbox вместо ARQ + APScheduler

- **Pressure:** два планировщика (APScheduler и ARQ cron), ARQ-очередь без DLQ/backlog-контракта, LMS-grader через `LPUSH/RPOP` + polling каждые 5 с, API пишет в PostgreSQL и отдельно в очередь/кеш (dual-write).
- **Decision:** единый TaskIQ: брокер и scheduler на Valkey-STATE; API пишет доменную запись и `outbox_events` в одной транзакции PostgreSQL; outbox-relay доставляет at-least-once с `idempotency_key`; воркеры идемпотентны, retry с backoff+jitter, после 3 попыток DLQ; пулы разделены по типам нагрузки; LMS-grader — задача TaskIQ.
- **Alternatives:** оставить ARQ+APScheduler с ручным DLQ (два планировщика и dual-write остаются); Kafka/внешний брокер (избыточно для ~116 peak RPS); синхронное выполнение в API (не проходит по latency/доступности).
- **Failure mode:** воркер падает после эффекта, но до ACK → повторная доставка; защита — idempotency key/уникальный индекс PostgreSQL. Outbox-relay падает → задачи не теряются, backlog растёт; алерт на oldest outbox age и bounded retention.
- **Evidence:** `worker.py`, `arq_worker.py`, `lms_grader_service.py`, `workers/queue.py`; invariant `OutboxEvent`; estimate row DB connections.

## Operations and rollout

План миграции по фазам (подробно — в `design.json` → `nextSteps` и `architectures[a].tradeoffs.migration`):

- **Phase 0 (P0, 1–2 недели):** ротировать секреты LiveKit/Valkey, убрать их из git; замерить envelope; зафиксировать SLO/RPO/RTO; провести учебное восстановление PostgreSQL; завести ADR; убрать дрейф контрактов (актуальный OpenAPI, README, Data Science-остатки).
- **Phase 1 (P0, 2–4 недели): Valkey-only.** `valkey-cache` (LRU, отдельный контейнер) + `valkey-state` (noeviction, AOF/HA); LiveKit на отдельный DB; `valkey-py`/`VALKEY_URL` в backend/scraper/recsys; `slowapi` и WS-handshake лимиты в Valkey; WS pub/sub по топикам + курсорная догрузка; удалить корректностные in-memory fallback.
- **Phase 2 (P0/P1, 3–6 недель): Qdrant-only.** Развернуть Qdrant; коллекции/payload-индексы/версии; backfill из pgvector/LightRAG + shadow-сравнение recall; переключить `recommendation_service`, `vacancy_digest`, `shop_recommendation_service`, `recsys`, `rag_service`; scraper → S3/PG → TaskIQ knowledge-ingest → Qdrant (без RAGFlow); вынести эмбеддинги/torch из API; удалить pgvector и `/data/rag`.
- **Phase 3 (P1, 4–8 недель): Модульный монолит, TaskIQ, данные.** `features/`+`shared/`, import-linter, лимиты 300/200; TaskIQ + transactional outbox + DLQ вместо ARQ/APScheduler и LMS-list; Alembic-only (убрать `db_init` DDL); партиционирование/ретеншен; бюджет соединений; аналитика на read-replica/materialized views.
- **Phase 4 (P1/P2, 4–8 недель): Frontend split.** Next.js `site/`: landing, `/vacancy/:id`, `/employers`, `/legal/*`, robots/sitemap/llms, JSON-LD/OG/canonical, публичный API `/api/public/*`; React+Vite `frontend/` на `app.x-trajectory.ru` (или `/app`): обновить OAuth redirect URI, CORS, CSP, cookie-домены, Nginx-роутинг; отдельные CI/CD, общий контракт OpenAPI, дизайн-токены; обновить React/TS/Vite, react-doctor 100/100, разбить файлы >200 строк.
- **Phase 5 (P1/P2, 6–10 недель): Наблюдаемость, HA, масштабирование.** OTel → Tempo/Loki/Prometheus/Grafana; SLO/RED/USE-алерты; API ≥2 реплики за LB; PostgreSQL HA + read-replica + PITR; Valkey HA; Qdrant снапшоты/реплики; модели recsys в S3, реплики recsys; LiveKit multi-node по триггеру 60–70%; scraper — отдельный хост; k6/chaos/restore drill.

## Risks and what breaks first

- Миграция pgvector/LightRAG → Qdrant может снизить recall рекомендаций/поиска без shadow-сравнения (Phase 2).
- Qdrant становится новой зависимостью: при недоступности/росте p95 нужны fallback и масштабирование (порог 5–10 млн векторов или RAM >70%).
- Valkey-state без HA/персистентности задерживает очереди/WS; нужны управляемый HA и алерты oldest-job age (Phase 1/5).
- Прямые вызовы LLM без gateway/квот создают риск расходов и каскадных таймаутов (до Phase 3).
- Разделение frontend усложняет OAuth redirects/CORS/CSP и синхронизацию дизайна/контрактов (Phase 4).
- Single host остаётся SPOF до Phase 5.
- Секреты LiveKit/Valkey в `livekit.yaml` скомпрометированы — ротировать немедленно (Phase 0).
- PII студентов/работодателей и ответы AI требуют контроля доступа, маскирования в логах и соответствия 152-ФЗ (постоянно).

**Что ломается первым:** эксплуатационная связка «один хост + тяжёлый API-контейнер + синхронные LLM-вызовы». При росте нагрузки первым упирается API (память/CPU), затем single PostgreSQL на тяжёлых чтениях/аналитике и отсутствие HA. Следующий ход при 10× росте: несколько узлов API/воркеров за LB, read-replica PostgreSQL, отдельный embedding/AI-пул; при 100× — шардирование БД и выделенный realtime-слой.

## Measurements that could overturn the decision

- Фактический peak RPS / concurrent WS / p95 API и памяти API: если peak <50 RPS и 1–2k WS, HA-фаза и 2+ реплики могут быть отложены; если >500 RPS или write >100 TPS, потребуется пересмотр DB-репликации/шардирования.
- Размер горячего множества Vector/Qdrant: если <100k векторов, одна нода Qdrant и его шардирование не нужны; если >5–10 млн или p95 >200 мс — репликация/шардирование Qdrant.
- Фактический объём Valkey state/queue и частота cache invalidation: если state мал и cache hit >95%, два инстанса всё равно нужны по eviction-политике; если state отсутствует — можно упростить.
- Результат shadow-сравнения recall Qdrant vs pgvector/LightRAG: если recall падает >5–10%, переключение блокируется до настройки эмбеддингов/индекса.
- Фактический RTO/PITR restore: если >2 ч, требуется изменить стратегию бэкапов/репликации до признания NFR-1 достигнутым.
- Стоимость LLM/квоты и доля ошибок провайдеров: если <100 вызовов/день и один провайдер, LangGraph/OpenRouter-слой можно внедрять позже.

## Next steps

См. `design.json` → `nextSteps` (Phase 0–5) и `architectures[a].tradeoffs.migration`. Ближайшие действия: замер envelope/SLO/RPO-RTO, ротация секретов, развёртывание Valkey cache/state, затем Qdrant backfill+shadow.

## Notes

(пусто)
