# Траектория (Traektoria) — Project Guidelines

SaaS для связки «студент ↔ вуз ↔ работодатель». Multi-tenant, трёхстороннее приложение: студенты, работодатели, администраторы.

## Code Quality Requirements

Проект требует **100/100** на doctor-инструментах. Все изменения должны сохранять эти оценки.

### Backend (Python) — `python-doctor`
- Запуск из `/root/traektoria/backend`: `python-doctor`
- Должен быть **100/100** по всем категориям: security, lint, complexity, structure, imports, exceptions, zen
- **Никогда не читерить**: не подавлять правила для complexity/zen через suppression. Чинить через реальный рефакторинг.
- Разрешённые suppression уже прописаны в `pyproject.toml` (bandit/B404, B603, structure/no-tests и т.д.)
- Ключевые zen-правила: функции ≤75 строк, nesting ≤5, params ≤10, no dense-code
- Ключевое complexity-правило: цикломатическая сложность <15 на функцию
- Писать маленькие функции, выносить хелперы заранее.

### Frontend (React/TypeScript) — `react-doctor`
- Запуск из `/root/traektoria/frontend`: `npx react-doctor`
- Должен быть **100/100**
- Следовать существующим паттернам в кодовой базе

## После написания кода

Всегда запускать соответствующий doctor после изменений:
- Python — `python-doctor` в `/root/traektoria/backend`
- React/TS — `npx react-doctor` в `/root/traektoria/frontend`

Если скор упал ниже 100 — чинить до завершения задачи.

После прохождения doctor-ов запустить `/security-review` для проверки уязвимостей. Критичные/high findings закрыть до завершения задачи.

## Git Workflow

Репозиторий: `shakhbanov/trajectory` (приватный)
Remote: `git@github.com:shakhbanov/trajectory.git`

### Когда пользователь говорит «Принято»

Это команда: закоммитить все текущие изменения и запушить прямо в `main`. Шаги:

1. Стейджить все изменённые файлы (не через `git add -A`, а поимённо или осмысленными группами; никогда не коммитить `.env`, ключи, секреты)
2. Закоммитить с осмысленным сообщением, описывающим изменения («why», не «what»)
3. Запушить в `origin main`

### Commit messages
- Ясные описательные сообщения, фокус на «почему», не «что»
- Заканчивать на `Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>`

### Важно
- Никогда не force-push
- Никогда не пушить секреты (`.env`, credentials.json и т.п.)

## Память (Claude Memory Compiler)

В проекте — многослойная память:

1. **`knowledge/`** — структурированная компилированная память (concepts, connections, daily). Собирается скриптом `scripts/compile_memory.py` по образцу [coleam00/claude-memory-compiler](https://github.com/coleam00/claude-memory-compiler).
   - `knowledge/daily/YYYY-MM-DD.md` — ежедневные заметки (пишутся во время работы)
   - `knowledge/concepts/*.md` — компилированные статьи по темам
   - `knowledge/connections/*.md` — статьи про пересечения тем
   - `knowledge/index.md` — автоматически собираемый индекс (подмешивается в SessionStart hook)
   - `knowledge/log.md` — лог компиляций
2. **Auto-memory Claude Code** — `/root/.claude/projects/-root-traektoria/memory/` — персональная память ассистента (user/feedback/project/reference).
3. **Slash-команда `/compile-memory`** — запуск компилятора вручную; также срабатывает раз в сутки через GitHub Action.

Во время работы:
- Пиши новые наблюдения в `knowledge/daily/<today>.md` как свободный текст.
- После нетривиальных решений запускай `/compile-memory` чтобы обновить индекс.
- Feedback от пользователя сохраняй в auto-memory (как обычно).

## Архитектура (краткий справочник)

- **Backend**: FastAPI + SQLAlchemy 2 (async) + Alembic + ARQ + Redis + PostgreSQL 16 + pgvector
- **Frontend**: единый Vite SPA, React 19, TypeScript 5 strict, Tailwind 4 + Radix + shadcn-стиль, Zustand + TanStack Query, React Router 7
- **Role-routing**: `/student/*`, `/employer/*`, `/admin/*`, `/` — публичный лендинг
- **Multi-tenant**: `University` → `User.university_id` → все запросы фильтруются по тенанту в middleware
- **Файлы**: S3 (Timeweb/Yandex/MinIO локально) с presigned URL-кешем
- **Видео**: LiveKit self-host
- **OAuth**: Yandex, VK ID, Mail.ru, GitHub

Подробный план: `/root/.claude/plans/https-docs-google-com-spreadsheets-d-1oi-refactored-waterfall.md`.

## Поведенческие принципы

Правила для уменьшения типичных ошибок LLM. Источник: [forrestchang/andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills).

### 1. Думать до кода

**Не гадать. Не прятать непонимание. Выносить трейдоффы.**

До реализации:
- Явно фиксировать допущения. Если не уверен — спрашивать.
- Если возможны несколько интерпретаций — предъявить их, не выбирать молча.
- Если есть простой вариант — сказать о нём. Возражать когда уместно.
- Если что-то неясно — остановиться, назвать то, что смущает, спросить.

### 2. Сначала простота

**Минимум кода, который решает задачу. Ничего спекулятивного.**

- Никаких фич сверх запрошенного.
- Никаких абстракций для одноразового кода.
- Никакой «гибкости»/«конфигурируемости» которой не просили.
- Никакой обработки ошибок для невозможных сценариев.
- Если написано 200 строк, а могло быть 50 — переписать.

Вопрос себе: «сеньор сказал бы, что это переусложнено?» Если да — упрощать.

### 3. Хирургические изменения

**Трогать только нужное. Убирать только свой мусор.**

При правке существующего кода:
- Не «улучшать» соседний код, комментарии, форматирование.
- Не рефакторить то, что не сломано.
- Следовать существующему стилю, даже если написал бы иначе.
- Заметил мёртвый код — упомянуть, не удалять.

Тест: каждая изменённая строка должна прослеживаться прямо к запросу пользователя.

### 4. Goal-driven execution

**Определить критерии успеха. Цикл до проверки.**

Превращать задачи в верифицируемые цели:
- «Добавить валидацию» → «Написать тесты на невалидные входы, потом сделать их зелёными»
- «Исправить баг» → «Написать тест, воспроизводящий баг, потом сделать его зелёным»
- «Отрефакторить X» → «Тесты зелёные до и после»

Для многошаговых задач — короткий план:
```
1. [Шаг] → verify: [проверка]
2. [Шаг] → verify: [проверка]
```
