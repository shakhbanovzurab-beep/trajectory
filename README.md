# Trajectory

Двусторонняя SaaS-платформа для рынка Data Science в России и СНГ. Агрегирует вакансии с HH.ru и DataScienceJobs, предоставляет AI-инструменты для соискателей и работодателей (рекомендации, тренажер собеседований, аналитика зарплат), сообщества по направлениям, личные сообщения, магазин профессиональной литературы и систему подписок.

Продакшен: **[trajectory.tech](https://trajectory.tech)** · Репозиторий: **[shakhbanov/trajectory](https://github.com/shakhbanov/trajectory)**

---

## Содержание

- [Архитектура](#архитектура)
- [Технологический стек](#технологический-стек)
- [Структура проекта](#структура-проекта)
- [Быстрый старт](#быстрый-старт)
- [Переменные окружения](#переменные-окружения)
- [Docker-сервисы](#docker-сервисы)
- [Аутентификация и безопасность](#аутентификация-и-безопасность)
- [API-эндпоинты](#api-эндпоинты)
- [Модели базы данных](#модели-базы-данных)
- [Внешние интеграции](#внешние-интеграции)
- [Функциональность](#функциональность)
- [Магазин (Pro-funnel)](#магазин-pro-funnel)
- [Подписки и платежи](#подписки-и-платежи)
- [Парсеры](#парсеры)
- [Тестирование](#тестирование)
- [CI/CD](#cicd)
- [Observability](#observability)
- [Миграции БД](#миграции-бд)
- [Резервные копии](#резервные-копии)
- [Качество кода](#качество-кода)
- [Деплой](#деплой)
- [Полезные команды](#полезные-команды)
- [Документация](#документация)

---

## Архитектура

```
Клиент (браузер / PWA)
        │
     Nginx (SSL termination, reverse proxy, HSTS)
        │
   ┌────┴──────┐
   │           │
FastAPI    LiveKit (7881)
(8000)         │
   │      Coturn (TURN)
   ├── Redis
   ├── PostgreSQL (asyncpg + pgvector)
   └── S3 (резюме, медиа, shop assets)
```

Монолитный бэкенд на FastAPI разделён на слои: роутеры (`app/api/`), сервисы (`app/services/`), модели (`app/models/`), Pydantic-схемы (`app/schemas/`). Фронтенд — SPA на React 19, отдаётся через Nginx, который также проксирует API-запросы и WebSocket.

Real-time (сообщения, нотификации, livestream) — через WebSocket с Redis pub/sub: событие, отправленное на одном uvicorn-воркере, доставляется подписчикам на всех остальных.

---

## Технологический стек

### Бэкенд

| Компонент | Технология |
|-----------|-----------|
| Фреймворк | FastAPI ≥ 0.115 |
| Сервер | Uvicorn ≥ 0.34 |
| ORM | SQLAlchemy 2.0 (async) |
| БД | PostgreSQL + pgvector (asyncpg ≥ 0.30) |
| Миграции | Alembic ≥ 1.14 |
| Кэш / pub-sub | Redis 7 (hiredis) |
| Auth | PyJWT + crypto, bcrypt |
| Rate-limit | slowapi |
| AI | OpenAI ≥ 1.0 (Realtime), DeepSeek |
| Платежи | T-Bank Acquiring API |
| Доставка | CDEK SDK (ПВЗ + офисы) |
| Файлы | Boto3 ≥ 1.35 (S3-совместимое) |
| Видео/голос | LiveKit API ≥ 0.7, LiveKit Ingress |
| Email | SMTP (smtplib) |
| Парсинг | httpx ≥ 0.28, BeautifulSoup4, pdfplumber, python-docx |
| Планировщик | APScheduler ≥ 3.10 |
| Push | pywebpush ≥ 2.0 (VAPID) |
| RAG | LightRAG ≥ 1.3 |
| Медиа-транскодинг | ffmpeg (голосовые + видео-заметки → mp4/webm) |
| Observability | sentry-sdk[fastapi], structlog, prometheus-fastapi-instrumentator |

### Фронтенд

| Компонент | Технология |
|-----------|-----------|
| Фреймворк | React 19 |
| Типизация | TypeScript 5.8 (strict) |
| Сборщик | Vite 6.2 |
| Стили | Tailwind 4.1 |
| UI | Radix UI + shadcn-style обёртки |
| Стейт | Zustand 5.0 (с persist) |
| Data fetching | TanStack React Query 5.90 |
| Таблицы | TanStack React Table 8.21 |
| Графики | Recharts 3.0 |
| Редакторы | Tiptap 3.20, Monaco Editor 4.7 |
| Виртуализация | react-virtuoso 4.18 (чат, длинные ленты) |
| Видео | livekit-client 2.18 |
| Карты | Leaflet 1.9 (ПВЗ CDEK) |
| i18n | i18next 25.8 |
| Анимации | Motion 12.23 |
| Markdown | react-markdown 10.1 + DOMPurify 3.3 |
| Observability | @sentry/react 8.42 |
| PWA | vite-plugin-pwa (Service Worker) |

### Инфраструктура

| Сервис | Образ |
|--------|-------|
| Backend | Python 3.12-slim + ffmpeg |
| Frontend | Node 20-alpine (сборка) → Nginx alpine (раздача) |
| PostgreSQL | pgvector/pgvector:pg16 |
| Redis | redis:7-alpine |
| LiveKit | livekit/livekit-server |
| TURN | coturn/coturn |
| Anti-bot (парсеры) | FlareSolverr |
| SSL | Certbot (Let's Encrypt) |

### Тестирование и качество

| Инструмент | Назначение |
|------------|-----------|
| pytest + pytest-asyncio | Unit + integration тесты backend |
| factory-boy + Faker | Фабрики тестовых данных |
| testcontainers | Изолированные PG + Redis в CI |
| schemathesis | Contract testing против OpenAPI |
| mutmut | Mutation testing в nightly CI |
| vitest + @testing-library/react | Unit тесты frontend |
| happy-dom + MSW | Эмуляция DOM и HTTP для фронт-тестов |
| Playwright (chromium) | E2E smoke тесты |
| k6 | Нагрузочные сценарии |
| OWASP ZAP | Baseline security scan в nightly |
| gitleaks | Pre-commit secret scanning |
| python-doctor / react-doctor | Code health, требование 100/100 |

---

## Структура проекта

```
trajectory/
├── backend/
│   ├── app/
│   │   ├── api/                  # Роутеры FastAPI (57+ модулей)
│   │   ├── models/               # SQLAlchemy модели (20+ таблиц)
│   │   ├── schemas/              # Pydantic схемы
│   │   ├── services/             # Бизнес-логика (50+ сервисов)
│   │   ├── parser/               # Парсеры HH.ru и DSJ
│   │   ├── tasks/                # Cron-задачи (напоминания, рассылки)
│   │   ├── utils/                # rate_limit, sql escape, url_safety,
│   │   │                         # ws_rate_limit, logging_config,
│   │   │                         # observability
│   │   ├── config.py             # Settings из env
│   │   ├── database.py           # AsyncSession + SSL-контекст
│   │   ├── db_init.py            # DDL на старте (DEPRECATED → Alembic)
│   │   └── main.py               # Lifespan, middleware, маршруты
│   ├── alembic/                  # Миграции БД
│   ├── tests/
│   │   ├── unit/                 # 40+ unit тестов (auth, SQL, rate, SSRF)
│   │   ├── integration/          # auth flow, shop, WS, multi-tenancy
│   │   ├── security/             # IDOR, authz boundaries
│   │   ├── contract/             # OpenAPI schema drift
│   │   ├── chaos/                # Resilience: Redis/DB down, cache fallback
│   │   ├── load/                 # k6 сценарии: login, checkout, health
│   │   ├── conftest.py           # Сеансовые фикстуры схемы
│   │   └── factories.py          # make_user, make_product
│   ├── scripts/
│   │   ├── entrypoint.sh         # (план) alembic upgrade → uvicorn
│   │   ├── seed_e2e.py           # Детерминированные тестовые юзеры
│   │   ├── backup_pg.sh          # Nightly pg_dump + S3
│   │   └── run_mutmut.sh         # Nightly mutation testing
│   ├── requirements.txt
│   ├── requirements-dev.txt      # pytest, factory-boy, schemathesis, ...
│   ├── pyproject.toml            # python-doctor + ruff + mypy + pytest
│   ├── Dockerfile
│   └── .env.example              # Шаблон — реальный .env в .gitignore
│
├── frontend/
│   ├── src/
│   │   ├── pages/                # 40+ страниц с lazy loading
│   │   │   ├── admin/            # Админ-панель (12+ страниц)
│   │   │   ├── employer/         # Кабинет работодателя (10+ страниц)
│   │   │   ├── shop/             # Каталог, корзина, заказы
│   │   │   └── seo/              # SEO-страницы направлений
│   │   ├── components/
│   │   │   ├── ui/               # Radix-обёртки
│   │   │   ├── layout/
│   │   │   ├── admin/            # B2C/B2B метрики, гипотезы, модерация
│   │   │   ├── employer/
│   │   │   └── channels/         # Chat, livestream, polls, reactions
│   │   ├── lib/
│   │   │   ├── api.ts            # REST-клиент
│   │   │   ├── authFetch.ts      # Global fetch interceptor с refresh
│   │   │   ├── sentry.ts         # @sentry/react init
│   │   │   ├── store.ts          # Zustand store + persist
│   │   │   ├── useWebSocket.ts   # WS-клиент с exp-backoff
│   │   │   ├── i18n.ts           # Переводы ru/en
│   │   │   └── chatDb*.ts        # IndexedDB кеш сообщений (Dexie)
│   │   ├── __tests__/            # vitest setup + MSW
│   │   └── sw.ts                 # Service Worker (PWA)
│   ├── e2e/                      # Playwright smoke tests
│   ├── vitest.config.ts
│   ├── playwright.config.ts
│   ├── Dockerfile
│   └── .env.example
│
├── nginx/                        # Reverse proxy, SSL, gzip
├── livekit/                      # Конфигурация видеосервера
├── coturn/                       # TURN для WebRTC
├── certbot/                      # SSL-сертификаты
├── docs/
│   ├── ALEMBIC.md                # Миграционная стратегия
│   ├── BACKUPS.md                # Runbook бэкапов
│   └── SECRETS.md                # Секреты + ротация
├── .github/workflows/
│   ├── ci.yml                    # Lint + doctors + tests + build + contract + e2e + security
│   ├── nightly.yml               # mutmut + OWASP ZAP baseline
│   └── load.yml                  # Manual k6 run
├── .pre-commit-config.yaml       # gitleaks + ruff + tsc + python-doctor
├── docker-compose.yml
├── start.sh                      # Автоматический деплой с SSL
├── CLAUDE.md                     # Инструкции для AI-ассистента
└── README.md
```

---

## Быстрый старт

### Требования

- Linux-сервер (Ubuntu 22.04+)
- Docker 24+ и Docker Compose v2
- Домен с A-записью на IP сервера
- PostgreSQL 16 с расширением pgvector (внешний или в Docker)

### Установка

```bash
git clone https://github.com/shakhbanov/trajectory.git
cd trajectory

cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
# Заполнить реальные значения (см. раздел "Переменные окружения")

chmod +x start.sh
sudo ./start.sh
```

`start.sh` автоматически устанавливает Docker, проверяет порты и DNS, получает сертификат Let's Encrypt через webroot challenge, собирает образы, запускает контейнеры и прогоняет health-checks.

### Локальная разработка

```bash
# Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
JWT_SECRET_KEY=dev-secret DATABASE_URL=... REDIS_URL=... \
  uvicorn app.main:app --reload

# Frontend
cd frontend
npm install --legacy-peer-deps
npm run dev   # Vite на :3000 с прокси к backend :8000

# Pre-commit хуки
pre-commit install
```

---

## Переменные окружения

Полный список с плейсхолдерами и комментариями — в [`backend/.env.example`](backend/.env.example) и [`frontend/.env.example`](frontend/.env.example). Ниже только ключевые группы.

### Базовые

| Переменная | Описание |
|-----------|---------|
| `DATABASE_URL` | `postgresql+asyncpg://user:pass@host:5432/dbname` |
| `DATABASE_SSL` | `auto` (по умолчанию, использует `ca.crt`) или `off` для dev/тестов |
| `REDIS_URL` | `redis://redis:6379/0` |
| `JWT_SECRET_KEY` | Минимум 32 байта; ротируется по [docs/SECRETS.md](docs/SECRETS.md) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Default `10080` (7 дней) для совместимости; в проде → `30` после выката refresh-flow |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Default `30` |
| `ADMIN_PASSWORD` | Первичный пароль админа (seed) |

### Внешние сервисы

| Переменная | Назначение |
|-----------|-----------|
| `DEEPSEEK_API_KEY` | AI-чат, юрист, классификация |
| `OPENAI_API_KEY` | Тренажер собеседований (Realtime API) |
| `HH_TOKEN`, `HH_OAUTH_*` | Парсинг и OAuth HH.ru |
| `TBANK_TERMINAL_KEY`, `TBANK_SECRET_KEY`, `TBANK_TEST_MODE` | T-Bank Acquiring |
| `CDEK_CLIENT_ID`, `CDEK_CLIENT_SECRET`, `CDEK_TEST_MODE` | Доставка |
| `SMTP_*` | Отправка email |
| `S3_*` | Хранение резюме, shop-assets, медиа |
| `LIVEKIT_*` | Видео/голос |
| `VAPID_*` | Web Push |
| `TELEGRAM_BOT_TOKEN` | Telegram OAuth + Telegram-канал с вакансиями |

### Observability

| Переменная | Описание |
|-----------|---------|
| `ENVIRONMENT` | `development` / `staging` / `production` |
| `RELEASE_VERSION` | Git SHA или тег — попадает в Sentry tags |
| `SENTRY_DSN` | Опционально; пусто = Sentry отключён |
| `SENTRY_TRACES_SAMPLE_RATE` | Default `0.1` |
| `LOG_FORMAT` | `plain` (dev) или `json` (prod) |
| `LOG_LEVEL` | `INFO` / `DEBUG` / `ERROR` |
| `EXPORT_METRICS` | `false`; `true` открывает `/metrics` для Prometheus |

### Frontend (Vite)

| Переменная | Описание |
|-----------|---------|
| `VITE_SENTRY_DSN` | Sentry для браузера, пусто = отключён |
| `VITE_RELEASE` | Git SHA для Sentry |
| `VITE_TELEGRAM_BOT_ID` | Для Telegram Login Widget |

---

## Docker-сервисы

| Сервис | Образ | Порты | Назначение |
|--------|-------|-------|-----------|
| **redis** | redis:7-alpine | 6379 (внутр.) | Кэш, сессии, pub/sub для WS |
| **backend** | Python 3.12 + ffmpeg | 8000 (внутр.) | FastAPI, парсеры, cron |
| **frontend** | Nginx alpine | 80, 443 | SPA + reverse proxy к backend и LiveKit |
| **livekit** | livekit-server | 7881, 50100-50200/UDP | Видео/голос |
| **coturn** | coturn | 3478, 5349, 30000-30500/UDP | TURN за NAT |
| **flaresolverr** | flaresolverr | 8191 (внутр.) | Cloudflare bypass для парсеров |
| **certbot** | certbot | — | Автопродление SSL |

---

## Аутентификация и безопасность

### JWT + refresh flow

- Access token: HS256 JWT с `sub`, `exp`, `type=access`. TTL настраивается через `ACCESS_TOKEN_EXPIRE_MINUTES`.
- Refresh token: opaque random (48 байт base64url), хранится как SHA-256 хэш в `auth_refresh_tokens`. TTL — 30 дней, rotation при каждом использовании.
- Rotation race-safe: `POST /auth/refresh` делает условный `UPDATE ... RETURNING`, так что два параллельных запроса не могут оба выдать новую пару.
- `POST /auth/logout` помечает refresh revoked_at.
- Frontend: глобальный `fetch`-interceptor ([`src/lib/authFetch.ts`](frontend/src/lib/authFetch.ts)) ловит 401, дёргает `/auth/refresh`, повторяет оригинальный запрос. Промис рефреша coalesced по нескольким параллельным вызовам.

### Pro-gate

`app.services.auth_service.require_pro` защищает `/channels`, `/dm`, `/interview`. Free-юзер получает 402, Pro — доступ. Admin обходит gate.

### Rate-limit

- HTTP: slowapi с ключом «user id или IP». `/auth/login` 5/min, `/auth/register` 3/min, `/auth/refresh` 30/min, `/auth/reset-password` 5/h.
- WebSocket: собственный sliding-window лимитер на IP, 30 handshake/мин на IP ([`app/utils/ws_rate_limit.py`](backend/app/utils/ws_rate_limit.py)). Закрывает соединение с кодом 1008 до accept.

### SSRF-защита

[`app/utils/url_safety.py`](backend/app/utils/url_safety.py) — `require_safe_url` / `is_safe_external_url`. Блокирует:
- не-http(s) схемы,
- резолв в loopback / private / link-local / multicast / reserved диапазоны (IPv4 + IPv6),
- неразрешимые хосты.

Применяется в `POST /calendar/webhooks` и в `fire_webhooks` (проверка повторяется при каждой отправке — защита от DNS rebinding).

### Security headers

Middleware в [`app/main.py`](backend/app/main.py) ставит на каждый ответ:
- `Content-Security-Policy` — `default-src 'self'` + явные allow-list для Tinkoff iframe, Telegram, WSS, blob: для медиа, inline для Tailwind/Vite
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY` + `frame-ancestors 'none'`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Resource-Policy: same-site`

### SQL injection

Весь SQL через SQLAlchemy (bindparams). ILIKE-пользовательский ввод эскейпится через [`app/utils/sql.py::escape_like`](backend/app/utils/sql.py).

### Pre-commit guards

`gitleaks` + `ruff` + `tsc --noEmit` + `python-doctor` блокируют коммит на утечки секретов и нарушения стиля до push.

---

## API-эндпоинты

Все пути имеют префикс `/api`. Swagger UI: `/api/docs` (если `ENABLE_DOCS=true`). OpenAPI schema: `/api/openapi.json`.

### Служебные

| Префикс | Модуль | Описание |
|---------|--------|---------|
| `/health/live` | health.py | Liveness probe |
| `/health/ready` | health.py | Readiness probe (PG + Redis) |
| `/metrics` | prometheus instrumentator | Только когда `EXPORT_METRICS=true` |

### Публичные

| Префикс | Модуль | Описание |
|---------|--------|---------|
| `/auth` | auth.py | Register, login, verify, refresh, logout, OAuth HH/Telegram, reset |
| `/vacancies` | vacancies.py | Список и фильтрация вакансий |
| `/stats`, `/analytics` | stats.py, analytics.py | Статистика, граф навыков |
| `/search` | global_search.py | Глобальный поиск |
| `/salary` | salary.py | Зарплатная аналитика |
| `/company-reviews` | company_reviews.py | Отзывы о компаниях |
| `/payments` | payments.py | Init + webhook T-Bank, тарифы |
| `/shop` (public) | shop_public.py | Каталог товаров, категории, детали |

### Авторизованные

| Префикс | Модуль | Описание |
|---------|--------|---------|
| `/chat` | chat.py | AI-чат с контекстом резюме |
| `/recommendations` | recommendations.py | AI-рекомендации вакансий |
| `/favorites` | favorites.py | Избранные вакансии |
| `/saved-searches` | saved_searches.py | Сохранённые поиски |
| `/skill-gap` | skill_gap.py | Анализ пробелов в навыках |
| `/notifications`, `/push` | notifications.py, push.py | Уведомления + Web Push |
| `/calendar` | calendar.py | События и webhooks |
| `/shop/cart`, `/shop/orders`, `/shop/reviews`, `/shop/wishlist`, `/shop/delivery` | shop*.py | Магазин для залогиненных |
| `/ai` | ai_proxy.py | Прокси AI-запросов |
| `/ws/chat` | ws.py | WebSocket (first-message auth) |

### Требуют Pro-подписку

| Префикс | Модуль | Описание |
|---------|--------|---------|
| `/channels` | channels.py + channel_features.py | Сообщества + polls + livestream + media |
| `/dm` | direct_messages.py | Личные сообщения (текст + голос + видео-заметки) |
| `/interview` | interview.py | Голосовой тренажер собеседований |
| `/neuro-lawyer` | neuro_lawyer.py | AI-юрист |
| `/sandbox` | sandbox.py | Песочница для кода |

### Работодатель

| Префикс | Модуль | Описание |
|---------|--------|---------|
| `/employer` | employer.py + employer_vacancies.py + employer_candidates.py | Компании, вакансии, кандидаты |
| `/employer/chat` | employer_chat.py | AI-ассистент работодателя |
| `/employer/files` | employer_files.py | S3-файлы |
| `/invitations` | invitations.py | Приглашения на собеседования |

### Админ-панель

| Префикс | Модуль | Описание |
|---------|--------|---------|
| `/admin` | admin.py + admin_reviews.py + admin_shop.py + admin_email.py | Юзеры, вакансии, shop, рассылки, цены |
| `/admin/metrics` | admin_metrics.py | B2C/B2B, когорты, RFM, воронка |
| `/admin/hypotheses` | admin_hypotheses.py | Гипотезы роста (ICE) |
| `/admin/ai-analyst` | admin_ai_analyst.py | AI-аналитик |

---

## Модели базы данных

| Модель | Таблица | Описание |
|--------|---------|---------|
| User | users | Email, роль, подписка, резюме, OAuth, embedding |
| RefreshToken | auth_refresh_tokens | Хэш токена, user_id FK, expires_at, revoked_at, UA/IP |
| Vacancy | vacancies | Название, компания, зарплата, навыки, направление, 384-dim embedding |
| CompanyProfile | company_profiles | Профили работодателей + S3 bucket |
| EmployerSubscription | employer_subscriptions | B2B тарифы |
| InterviewInvitation | interview_invitations | Приглашения на интервью |
| FavoriteVacancy | favorite_vacancies | Избранные вакансии |
| SavedSearch | saved_searches | Сохранённые фильтры + уведомления |
| Channel | channels | Сообщества по направлениям |
| ChannelMessage | channel_messages | Сообщения + poll, reactions, медиа, replies |
| ChannelAdmin | channel_admins | Per-channel админы |
| ChannelBan | channel_bans | Баны в каналах |
| DirectConversation / DirectMessage / DirectMessageReaction | direct_* | Личные переписки |
| CompanyReview | company_reviews | Отзывы + голоса |
| EmployerFile | employer_files | Файлы работодателей в S3 |
| Calendar + Webhooks | calendar_events, calendar_webhooks | События + outbound webhooks |
| InterviewSession | interview_sessions | Сессии тренажёра |
| UserEventLog | user_event_logs | Аналитика событий |
| PageView | page_views | Просмотры страниц + UTM |
| GrowthHypothesis | growth_hypotheses | AI + ручные гипотезы, ICE |
| Skill | skill_relationships | Граф связей между навыками |
| TelegramIngest | telegram_ingest | Модерация вакансий из Telegram-канала |
| ShopCategory / ShopProduct / ShopProductImage | shop_* | Каталог магазина |
| ShopCartItem / ShopOrder / ShopOrderItem | shop_cart_*, shop_orders, shop_order_items | Корзина и заказы |
| ShopPromoCode | shop_promo_codes | Промокоды |
| ShopReview / ShopReviewVote | shop_reviews, shop_review_votes | Отзывы на товары |
| ShopWishlistItem | shop_wishlist_items | Wishlist |

Полный перечень индексов и DDL — в [`app/db_init.py`](backend/app/db_init.py) и [`alembic/versions/`](backend/alembic/versions/).

---

## Внешние интеграции

| Сервис | Назначение | Модуль |
|--------|-----------|--------|
| **HH.ru API** | Парсинг вакансий (25+ запросов каждые 6ч), OAuth, импорт резюме | `parser/hh_client.py`, `services/auth_service.py` |
| **DataScienceJobs** | Парсинг DS-вакансий через FlareSolverr | `parser/dsj_parser.py` |
| **Telegram** | OAuth Login Widget, ingest-канал вакансий | `services/auth_service.py`, `api/telegram_webhook.py` |
| **DeepSeek** | AI-чат, гипотезы, нейро-юрист, классификация | `services/chat_service.py`, `hypotheses_service.py` |
| **OpenAI Realtime** | Голосовой тренажёр собеседований (GPT-4o) | `services/interview_ai_service.py` |
| **T-Bank Acquiring** | Pro-подписка + Shop checkout | `services/payment_service.py`, `shop_payment_service.py` |
| **CDEK** | Пункты выдачи + расчёт доставки для Shop | `services/cdek_service.py` |
| **S3 (Timeweb)** | Резюме, аватары, shop-assets, медиа-сообщения | `services/s3_service.py` |
| **LiveKit + Coturn** | Видеозвонки, livestream в каналах, собеседования | `services/video_service.py` |
| **SMTP** | Email-верификация, активация подписки, напоминания, заказы | `services/email_service.py` |
| **Web Push (VAPID)** | Push-уведомления о новых вакансиях и сообщениях | `services/push_service.py` |
| **LightRAG** | RAG для контекстного поиска | `services/rag_service.py` |
| **FlareSolverr** | Cloudflare-bypass для парсеров | конфиг через `FLARESOLVERR_URL` |

---

## Функциональность

### Соискатель (Free)

- Регистрация по email или через HH.ru / Telegram OAuth
- Загрузка резюме (PDF, DOCX, DOC, TXT, RTF) с автопарсингом
- Просмотр 6000+ вакансий Data Science / ML / DE / DA / NLP / CV / MLOps
- Фильтрация по направлению, зарплате, опыту, городу, навыкам
- Сохранённые поиски с push-уведомлениями
- Избранные вакансии
- AI-рекомендации (на основе резюме + предпочтений)
- Анализ пробелов в навыках
- Статистика зарплат, граф навыков
- Отзывы о компаниях
- Магазин книг и курсов по DS
- Двуязычный интерфейс (ru/en)
- PWA с офлайн-режимом

### Соискатель (Pro)

- Сообщества по направлениям (текст + голосовые + видео-заметки + опросы + реакции + livestream)
- Личные сообщения с медиа и транскрибацией голоса
- Тренажер собеседований с AI (голосовой, real-time обратная связь)
- Песочница для кода (Blind75)
- Нейро-юрист по трудовому праву РФ
- Безлимитные AI-рекомендации и чат
- Специальные цены на книги в магазине

### Работодатель

- Профиль компании (логотип, описание, S3-bucket)
- Создание и управление вакансиями
- Поиск и фильтрация кандидатов
- Приглашения на собеседования
- Видеозвонки (LiveKit) с шарингом экрана и белой доской
- Календарь собеседований с outbound webhooks
- AI-ассистент для анализа кандидатов
- Управление файлами (share-links, папки)
- B2B-подписки (Starter / Growth / Enterprise)

### Админ-панель

- Дашборд с ключевыми метриками
- Управление юзерами (block, verify, delete)
- Управление вакансиями (массовые операции)
- Управление парсером (статус, ручной запуск с SSE-стримингом прогресса)
- Модерация каналов, per-channel админы
- Управление отзывами (CSV-импорт)
- Управление магазином: товары, категории, промокоды, статусы заказов
- Динамические цены подписок (B2C + B2B), синхронизируются с лендингом и промптами
- Трафик-аналитика (устройства, браузеры, UTM)
- B2C-метрики (retention, churn, TTFV, LTV, MAU, воронка)
- B2B-метрики (MRR, ARR, ARPU, churn, burn)
- Когортный анализ, RFM-сегментация
- AI-гипотезы роста (ICE-scoring)
- AI-аналитик с доступом к метрикам
- Мониторинг токенов AI (стоимость по моделям)
- Очистка кэшей

---

## Магазин (Pro-funnel)

Магазин профессиональной литературы по Data Science — это **воронка для Pro-подписки**, а не отдельный центр прибыли. Книги со скидкой доступны только Pro-юзерам, прочие видят обычную цену.

- Каталог с фильтрами, сортировкой, поиском, категориями
- Корзина + wishlist, промокоды
- Checkout с выбором доставки: цифровая (S3 download), курьер/ПВЗ CDEK
- Оплата через T-Bank Acquiring (webhook идёмпотентен при replay)
- Inline-редактирование получателя и ПВЗ для pending-заказов
- Отзывы с голосованием
- Скачивание цифровых товаров через pre-signed S3 URLs после оплаты
- Админ-парсер книг с 5 издательств (Piter, DMK, BHV, Alpina, Eksmo) через SSE-стриминг прогресса
- Inline-редактирование цен/stock в админ-таблице товаров

### Безопасность checkout

Резервирование stock атомарно: `SELECT ... FOR UPDATE` по отсортированным `product_id` + inline-декремент в одной транзакции. Параллельные 50 заказов на stock=10 гарантированно завершаются ровно 10 успешными, 40 получают 409.

---

## Подписки и платежи

### B2C

| Тариф | Срок | Настройка |
|-------|------|-----------|
| Free | Бессрочно | — |
| Pro | 31 день | Цена в `pricing_config` |
| Pro Annual | 366 дней | Цена в `pricing_config` |

### B2B

| Тариф | Настройка |
|-------|-----------|
| Starter | Цена в `pricing_config` |
| Growth | Цена в `pricing_config` |
| Enterprise | Цена в `pricing_config` |

Цены редактируются в админке и автоматически синхронизируются с лендингом, страницей тарифов, платёжным потоком, метриками и AI-промптами.

### Платёжный поток T-Bank

1. `POST /api/payments/init` → Trajectory вызывает T-Bank Init, возвращает URL
2. Пользователь оплачивает на стороне T-Bank
3. T-Bank шлёт webhook → `POST /api/payments/webhook` (HMAC-SHA256 проверка)
4. Бэкенд активирует подписку, шлёт email
5. За 3 дня до окончания — напоминание (cron, ежедневно 09:00)

Для Shop-ордеров — аналогичный флоу через `shop_webhooks.py`. Webhook идёмпотентен: повторный `Status=CONFIRMED` не меняет состояние и не декрементит stock повторно (stock уже зарезервирован при оформлении).

---

## Парсеры

### HH.ru (`parser/hh_parser.py`)

- 25+ поисковых запросов покрывают все направления Data Science
- Запускается автоматически каждые `PARSE_INTERVAL_HOURS` часов
- Дедупликация по URL вакансии
- Автоклассификация по направлению (ML / DE / DA / NLP / CV / MLOps)
- Перевод описаний на второй язык

### DataScienceJobs (`parser/dsj_parser.py`)

- Парсинг через FlareSolverr (Cloudflare bypass)
- Постраничная навигация
- HTML-парсинг деталей

### Shop-парсер (`services/shop_parser_service.py`)

- 5 издательств: Piter, DMK, BHV, Alpina, Eksmo
- SSE-стриминг прогресса (per-URL события)
- Защита от timeout при 100+ URL в батче

### Telegram-канал

- `telegram_ingest.py` + `telegram_webhook.py`: модерация вакансий из Telegram
- Встраивание в ленту после ручного approve

Ручной запуск: `POST /api/admin/parser/*/run`.

---

## Тестирование

Полный стек автоматических проверок, 107+ зелёных тестов за ~10 секунд на живом стеке.

### Бэкенд (pytest)

```bash
cd backend
pip install -r requirements-dev.txt
TRAJECTORY_TEST_DATABASE_URL=postgresql+asyncpg://... \
TRAJECTORY_TEST_REDIS_URL=redis://... \
DATABASE_URL=... DATABASE_SSL=off JWT_SECRET_KEY=test \
pytest
```

| Категория | Где | Что покрывает |
|-----------|-----|---------------|
| `tests/unit/` | 40+ тестов | JWT, SQL escape, rate-limit key, SSRF, WS rate-limit, Telegram HMAC, Pro-gate, refresh-token hash |
| `tests/integration/` | 22 теста | Register→verify→login→refresh→logout, concurrent refresh race (only-one-wins), shop checkout happy path, **50 параллельных checkouts на stock=10**, cancel restores, payment webhook idempotency, WS first-message auth |
| `tests/security/` | 18 тестов | Cross-user order leak, DM isolation, saved-search ownership, favorites separation, calendar ownership, anonymous-reject matrix, admin/employer-gate, Pro-gate |
| `tests/contract/` | 4 теста | OpenAPI схема, покрытие операций, 422-only sentinel, health-endpoint shape |
| `tests/chaos/` | 7 тестов | Redis-fallback, cache TTL в памяти, `/health/ready` → 503 при Redis/DB down, 20 concurrent cache_incr без потерь |
| `tests/load/` | k6 скрипты | `health_baseline.js`, `auth_login.js`, `shop_checkout_race.js` |

Конфиги: [`backend/pyproject.toml`](backend/pyproject.toml) ([tool.pytest.ini_options], session-scoped event loop). Фабрики — [`tests/factories.py`](backend/tests/factories.py).

### Фронтенд (vitest + Playwright)

```bash
cd frontend
npm install --legacy-peer-deps
npm test                      # vitest run
npm run test:cov              # с coverage (v8)
npx playwright install chromium
npx playwright test           # E2E smoke
```

| Что | Где |
|-----|-----|
| vitest unit | `src/lib/__tests__/*.test.ts` (safeRedirect, URL safety, форматирование) |
| Playwright smoke | `e2e/smoke/{home,auth,api-health}.spec.ts` |

### Nightly

- `mutmut` — mutation testing по `auth_service`, `shop_order_service`, `utils/sql`
- OWASP ZAP baseline scan против staging

### Ручной запуск нагрузки

```bash
k6 run --env API_BASE_URL=https://staging.trajectory.tech \
  backend/tests/load/health_baseline.js
```

См. [`backend/tests/load/README.md`](backend/tests/load/README.md).

---

## CI/CD

GitHub Actions, 3 workflow:

### `.github/workflows/ci.yml` — на каждый PR/push

| Job | Что делает |
|-----|-----------|
| `backend-lint` | ruff + mypy + python-doctor (100/100) |
| `backend-test` | pytest против PG 16 + Redis services, с coverage |
| `frontend-lint` | tsc --noEmit + react-doctor (100/100) |
| `frontend-test` | vitest run с coverage |
| `frontend-build` | vite build (артефакт) |
| `contract` | pytest tests/contract против живого FastAPI |
| `e2e` | Playwright smoke против собранной связки (continue-on-error пока стек стабилизируется) |
| `security-scan` | Trivy filesystem + OSV-scanner |

### `.github/workflows/nightly.yml` — 03:17 UTC

| Job | Что делает |
|-----|-----------|
| `mutmut` | Mutation testing на security-критичных модулях (~30 мин) |
| `zap-baseline` | OWASP ZAP baseline scan (passive), HTML/JSON/MD артефакты |

### `.github/workflows/load.yml` — `workflow_dispatch`

Установка k6, выбор сценария и target URL, JSON результаты артефактом.

### Pre-commit

`.pre-commit-config.yaml`:
- `gitleaks` — поиск секретов в staged diff
- `ruff` + `ruff-format` — бэкенд
- `tsc --noEmit` — фронтенд
- `python-doctor` — локальный гейт

```bash
pre-commit install
```

---

## Observability

### Backend

- **Sentry:** `sentry-sdk[fastapi]` с интеграциями Starlette, FastAPI, SQLAlchemy, Redis, asyncio. Dropпает routine 401/402/403/404/422/429. Init в [`app/utils/observability.py`](backend/app/utils/observability.py).
- **structlog:** JSON renderer в проде (`LOG_FORMAT=json`), human-readable в dev. `app.utils.logging_config.configure_logging`.
- **Prometheus:** `prometheus-fastapi-instrumentator` за флагом `EXPORT_METRICS=true`. Эндпоинт `/metrics` исключён из аутентификации, должен быть закрыт в nginx от внешнего доступа.
- **Deep health:** `/api/health/live` (always 200) + `/api/health/ready` (PG `SELECT 1` + Redis `PING`, возвращает 503 при деградации).

### Frontend

- **@sentry/react:** opt-in через `VITE_SENTRY_DSN`. Release через `VITE_RELEASE`. Init в [`src/lib/sentry.ts`](frontend/src/lib/sentry.ts).

---

## Миграции БД

**Текущее состояние (honest):** в проекте две параллельные системы управления схемой:

1. `app/db_init.py` (885 строк) — `CREATE TABLE IF NOT EXISTS`, вызывается на старте FastAPI. Сейчас это реальный source of truth.
2. `alembic/versions/` — инкрементальные миграции для изменений.

Цикл в revision graph (дубликат `a1b2c3d4e5f6`) устранён, но миграции ALTER-ят таблицы, которые создаёт `db_init.py` — так что `alembic upgrade head` на пустой БД сейчас не работает.

Переход к Alembic-only расписан в [docs/ALEMBIC.md](docs/ALEMBIC.md):
- **Milestone 1** (выполнен): цикл разорван, `auth_refresh_tokens` добавлен как миграция, `db_init.py` помечен DEPRECATED.
- **Milestone 2**: baseline-миграция через `pg_dump --schema-only` → `alembic stamp baseline` на прод.
- **Milestone 3**: удаление `db_init.py`, `alembic upgrade head` в entrypoint контейнера.

### Работа с миграциями сейчас

```bash
cd backend
DATABASE_URL=... DATABASE_SSL=off alembic current
DATABASE_URL=... DATABASE_SSL=off alembic heads
DATABASE_URL=... DATABASE_SSL=off alembic revision -m "описание"
DATABASE_URL=... DATABASE_SSL=off alembic upgrade head  # только после Milestone 2
```

Не добавляйте новые таблицы в `db_init.py` — пишите Alembic revision.

---

## Резервные копии

Скрипт [`backend/scripts/backup_pg.sh`](backend/scripts/backup_pg.sh): `pg_dump | gzip` в `BACKUP_DIR`, опциональный push в S3, retention 14 дней.

```bash
DATABASE_URL=postgresql://... \
BACKUP_DIR=/var/backups/trajectory \
BACKUP_S3_TARGET=s3://trajectory-backups/pg \
bash backend/scripts/backup_pg.sh
```

Cron-пример и процедура восстановления — в [docs/BACKUPS.md](docs/BACKUPS.md).

---

## Качество кода

### Backend — python-doctor

```bash
cd backend && python-doctor
```

Проверяет security (bandit), lint (ruff), сложность (CC < 15), структуру, импорты, исключения, zen (функции ≤ 75 строк, nesting ≤ 5). **Целевой балл: 100/100**.

Конфигурация в `pyproject.toml`. Явные suppress только там, где это обосновано комментарием.

### Frontend — react-doctor

```bash
cd frontend && npx react-doctor
```

Проверяет мёртвый код, каскадные setState, fetch в useEffect, пропсы, зависимости, мутации без invalidate. **Целевой балл: 100/100**.

Конфигурация в `react-doctor.config.json`.

Оба инструмента запускаются в CI и через pre-commit. Падение ниже 100/100 блокирует merge.

---

## Деплой

### Автоматический

```bash
sudo ./start.sh
```

### Ручной

```bash
docker compose build
docker compose up -d
docker compose logs -f

# Только бэкенд
docker compose build --no-cache backend && docker compose up -d backend

# Только фронтенд
docker compose build --no-cache frontend && docker compose up -d frontend
```

### SSL

Let's Encrypt обновляется автоматически каждые 12ч. При первом деплое `start.sh` получает сертификат через webroot challenge.

### Постдеплой-чеклист

- [ ] `curl -sf https://trajectory.tech/api/health/live` → `{"status":"ok"}`
- [ ] `curl -sf https://trajectory.tech/api/health/ready` → `{"status":"ok","checks":{"db":true,"redis":true}}`
- [ ] `SENTRY_DSN` выставлен — sanity-check бросить исключение и увидеть его в Sentry
- [ ] `VITE_SENTRY_DSN` выставлен на фронте
- [ ] `ACCESS_TOKEN_EXPIRE_MINUTES=30` (когда refresh-flow выкатан полностью)
- [ ] CSP не ломает `/` — проверить DevTools console на CSP violations

---

## Полезные команды

```bash
# Статус
docker compose ps
docker compose logs backend -f
docker compose logs frontend -f

# Перезапуск
docker compose restart backend
docker compose restart frontend
docker compose down

# Пересборка
docker compose up -d --build

# Shell-доступ
docker compose exec backend bash
docker compose exec redis redis-cli

# Миграции
docker compose exec backend alembic current
docker compose exec backend alembic upgrade head

# Резервная копия
docker compose exec backend bash scripts/backup_pg.sh

# Доктора
docker compose exec backend python-doctor
cd frontend && npx react-doctor

# Тесты
docker compose exec backend pytest -q
cd frontend && npm test

# Диск
docker system df
```

---

## Документация

| Документ | Описание |
|----------|---------|
| [docs/ALEMBIC.md](docs/ALEMBIC.md) | План миграции с `db_init.py` на Alembic-only |
| [docs/BACKUPS.md](docs/BACKUPS.md) | Бэкапы, cron, процедура restore, drill |
| [docs/SECRETS.md](docs/SECRETS.md) | Ротация секретов, runbook на утечку |
| [backend/tests/load/README.md](backend/tests/load/README.md) | Нагрузочные сценарии k6 |
| [CLAUDE.md](CLAUDE.md) | Инструкции для AI-ассистента + политики кода |

---

## Лицензия

Проприетарный код. Все права защищены.
