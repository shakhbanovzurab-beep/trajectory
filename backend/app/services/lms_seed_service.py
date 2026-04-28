"""Idempotent pilot-course seeder. Creates «Рекомендательные системы —
практика» with a single module and 11 steps — one of every step_type and
every quiz mode, so the design system is exercised end-to-end.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import LMSCourse, LMSLesson, LMSModule, LMSStep

_COURSE_SLUG = "recsys-practice"


def _now_naive_utc() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


async def _get_or_create_course(db: AsyncSession) -> LMSCourse:
    r = await db.execute(select(LMSCourse).where(LMSCourse.slug == _COURSE_SLUG))
    course = r.scalar_one_or_none()
    if course:
        return course
    course = LMSCourse(
        slug=_COURSE_SLUG,
        title="Рекомендательные системы — практика",
        subtitle="Пилотный курс, демонстрирующий все типы шагов LMS",
        description=(
            "Живой каталог инструментов обучения: блоки теории, квизы четырёх "
            "разновидностей, таблицы данных, Python- и SQL-ранеры, интерактивный "
            "Jupyter-notebook, видеоурок и итоговый проект."
        ),
        tags=["ml", "recsys", "python", "sql"],
        difficulty="intermediate",
        duration_hours=6,
        status="published",
        is_pro_only=True,
        published_at=_now_naive_utc(),
    )
    db.add(course)
    await db.flush()
    return course


async def _get_or_create_module(db: AsyncSession, course_id: int) -> LMSModule:
    r = await db.execute(
        select(LMSModule).where(
            LMSModule.course_id == course_id,
            LMSModule.slug == "playground",
        ),
    )
    module = r.scalar_one_or_none()
    if module:
        return module
    module = LMSModule(
        course_id=course_id,
        slug="playground",
        title="Витрина инструментов",
        description="По одному шагу каждого типа.",
        sort_order=10,
    )
    db.add(module)
    await db.flush()
    return module


async def _get_or_create_lesson(db: AsyncSession, module_id: int) -> LMSLesson:
    r = await db.execute(
        select(LMSLesson).where(
            LMSLesson.module_id == module_id,
            LMSLesson.slug == "all-tools",
        ),
    )
    lesson = r.scalar_one_or_none()
    if lesson:
        return lesson
    lesson = LMSLesson(
        module_id=module_id,
        slug="all-tools",
        title="Все инструменты в одном уроке",
        summary="Проходим каждый тип шага по очереди.",
        sort_order=10,
    )
    db.add(lesson)
    await db.flush()
    return lesson


def _block_step() -> dict[str, Any]:
    return {
        "slug": "intro",
        "title": "Введение",
        "step_type": "block",
        "sort_order": 10,
        "xp_reward": 5,
        "estimated_minutes": 2,
        "content": {
            "markdown": (
                "# Добро пожаловать\n\n"
                "В этом уроке вы увидите **все типы шагов** Trajectory Learn. "
                "Каждый шаг — живой: попробуйте ответить, запустить, исправить.\n\n"
                "Это — простой блок с markdown. Без кнопок: просто прочитайте и идите дальше."
            ),
        },
    }


def _quiz_single_step() -> dict[str, Any]:
    return {
        "slug": "quiz-single",
        "title": "Квиз (один ответ)",
        "step_type": "quiz",
        "sort_order": 20,
        "xp_reward": 10,
        "estimated_minutes": 2,
        "is_graded": True,
        "content": {
            "mode": "single",
            "prompt": "Что соответствует столбцам матрицы `item2genre_matrix`?",
            "options": [
                {
                    "id": "book", "text": "Книга",
                    "is_correct": False,
                    "explanation": (
                        "Нет. Строки матрицы — книги, а столбцы — признаки жанров."
                    ),
                },
                {
                    "id": "genre", "text": "Жанр",
                    "is_correct": True,
                    "explanation": (
                        "Верно. В `genres_csr_col_idx` — индексы жанров."
                    ),
                },
                {
                    "id": "author", "text": "Автор",
                    "is_correct": False,
                    "explanation": "Нет: авторы живут в отдельной матрице.",
                },
            ],
        },
    }


def _quiz_multi_step() -> dict[str, Any]:
    return {
        "slug": "quiz-multi",
        "title": "Квиз (несколько ответов)",
        "step_type": "quiz",
        "sort_order": 30,
        "xp_reward": 15,
        "estimated_minutes": 3,
        "is_graded": True,
        "content": {
            "mode": "multi",
            "prompt": (
                "Чем отличаются коллаборативный и контентный подходы к генерации "
                "рекомендаций? Отметьте все правильные варианты."
            ),
            "options": [
                {
                    "id": "a",
                    "text": (
                        "Контентный использует свойства контента, а коллаборативный — "
                        "совместную историю пользователей."
                    ),
                    "is_correct": True,
                    "explanation": (
                        "Верно. Контентный подход не требует данных о других "
                        "пользователях — достаточно признаков предмета."
                    ),
                },
                {
                    "id": "b",
                    "text": (
                        "Контентный не требует никаких данных, коллаборативный "
                        "использует все доступные данные."
                    ),
                    "is_correct": False,
                    "explanation": (
                        "Нет. Контентный всё же требует признаков контента."
                    ),
                },
                {
                    "id": "c",
                    "text": "Контентный требует меньше данных, коллаборативный — больше.",
                    "is_correct": True,
                    "explanation": (
                        "Верно. Коллаборативный основан на объёмной истории "
                        "поведения пользователей; контентный работает на данных справочника."
                    ),
                },
            ],
        },
    }


def _quiz_text_step() -> dict[str, Any]:
    return {
        "slug": "quiz-text",
        "title": "Квиз (ввод ответа)",
        "step_type": "quiz",
        "sort_order": 40,
        "xp_reward": 10,
        "estimated_minutes": 2,
        "is_graded": True,
        "content": {
            "mode": "text",
            "prompt": "Какой жанр преобладает в полученных рекомендациях?",
            "placeholder": "Одно слово на английском",
            "case_sensitive": False,
            "accept": ["Fiction", "fiction"],
            "explanation_correct": (
                "**Верный ответ — Fiction!** За него отдано наибольшее количество "
                "голосов. Это согласуется со списком жанров, предпочитаемых пользователем."
            ),
            "explanation_wrong": (
                "Подумайте: какой жанр отметил пользователь `1000010` больше всего раз?"
            ),
        },
    }


def _quiz_match_step() -> dict[str, Any]:
    return {
        "slug": "quiz-match",
        "title": "Квиз (соединить пары)",
        "step_type": "quiz",
        "sort_order": 50,
        "xp_reward": 20,
        "estimated_minutes": 3,
        "is_graded": True,
        "content": {
            "mode": "match",
            "prompt": (
                "Соедините алгоритм машинного обучения с его характерным гиперпараметром."
            ),
            "left": [
                {"id": "lr", "text": "Логистическая регрессия"},
                {"id": "rf", "text": "Случайный лес"},
                {"id": "gb", "text": "Градиентный бустинг"},
                {"id": "svm", "text": "SVM (опорных векторов)"},
                {"id": "knn", "text": "K-ближайших соседей"},
                {"id": "dnn", "text": "Глубокая нейронная сеть"},
            ],
            "right": [
                {"id": "ntrees", "text": "Число деревьев"},
                {"id": "kn", "text": "Количество соседей"},
                {"id": "reg", "text": "Способ регуляризации (l1/l2/elasticnet)"},
                {"id": "sub", "text": "Доля данных для дерева (subsample)"},
                {"id": "gamma", "text": "Коэффициент ядра gamma"},
                {"id": "layers", "text": "Количество слоёв"},
            ],
            "pairs": [
                {"left": "lr", "right": "reg"},
                {"left": "rf", "right": "ntrees"},
                {"left": "gb", "right": "sub"},
                {"left": "svm", "right": "gamma"},
                {"left": "knn", "right": "kn"},
                {"left": "dnn", "right": "layers"},
            ],
        },
    }


def _table_step() -> dict[str, Any]:
    return {
        "slug": "events-table",
        "title": "Таблица событий",
        "step_type": "table",
        "sort_order": 60,
        "xp_reward": 5,
        "estimated_minutes": 2,
        "content": {
            "title": "Пример матрицы действий пользователей",
            "columns": [
                {"key": "user_id", "label": "user_id", "type": "number"},
                {"key": "is_call", "label": "is_call", "type": "number"},
                {"key": "is_message", "label": "is_message", "type": "number"},
                {"key": "is_sale", "label": "is_sale", "type": "number"},
            ],
            "rows": [
                {"user_id": 1, "is_call": 1, "is_message": 0, "is_sale": 0},
                {"user_id": 2, "is_call": 0, "is_message": 1, "is_sale": 0},
                {"user_id": 3, "is_call": 1, "is_message": 0, "is_sale": 1},
                {"user_id": 4, "is_call": 1, "is_message": 0, "is_sale": 0},
                {"user_id": 5, "is_call": 1, "is_message": 0, "is_sale": 1},
                {"user_id": 6, "is_call": 1, "is_message": 1, "is_sale": 1},
                {"user_id": 7, "is_call": 0, "is_message": 1, "is_sale": 0},
            ],
        },
    }


def _python_step() -> dict[str, Any]:
    starter = (
        "import numpy as np\n"
        "import matplotlib.pyplot as plt\n\n"
        "x = np.linspace(0, 6.28, 200)\n"
        "plt.plot(x, np.sin(x), label='sin')\n"
        "plt.plot(x, np.cos(x), label='cos')\n"
        "plt.legend(); plt.grid(True); plt.title('Тригонометрия')\n"
        "plt.show()\n"
    )
    return {
        "slug": "python-run",
        "title": "Python-ранер",
        "step_type": "python",
        "sort_order": 70,
        "xp_reward": 30,
        "estimated_minutes": 6,
        "is_graded": False,
        "content": {
            "starter_code": starter,
            "packages": ["numpy", "matplotlib"],
            "hint": (
                "Вызов `plt.show()` рендерит график прямо под редактором. "
                "Попробуйте `plt.plot(x, np.sin(x) * np.cos(x))` для красивой кривой."
            ),
        },
    }


def _sql_step() -> dict[str, Any]:
    return {
        "slug": "sql-run",
        "title": "SQL-ранер",
        "step_type": "sql",
        "sort_order": 80,
        "xp_reward": 20,
        "estimated_minutes": 4,
        "is_graded": False,
        "content": {
            "starter_query": (
                "-- Все таблицы учебной БД:\n"
                "SELECT table_schema, table_name\n"
                "FROM information_schema.tables\n"
                "WHERE table_schema NOT IN ('pg_catalog', 'information_schema')\n"
                "ORDER BY table_schema, table_name;\n"
            ),
            "hint": (
                "Автодополнение знает все таблицы и колонки учебной БД `student`. "
                "Начните печатать `SELECT * FROM ` — появятся подсказки."
            ),
        },
    }


def _notebook_step() -> dict[str, Any]:
    return {
        "slug": "notebook",
        "title": "Jupyter-notebook",
        "step_type": "notebook",
        "sort_order": 90,
        "xp_reward": 25,
        "estimated_minutes": 8,
        "content": {
            "packages": ["numpy", "pandas", "matplotlib"],
            "cells": [
                {
                    "type": "markdown",
                    "source": (
                        "# Анализ случайных блужданий\n\n"
                        "Выполняйте ячейки по порядку. Переменные живут между ячейками "
                        "(shared kernel), как в настоящем Jupyter."
                    ),
                },
                {
                    "type": "code",
                    "source": (
                        "import numpy as np\n"
                        "import pandas as pd\n"
                        "np.random.seed(42)\n"
                        "walk = np.cumsum(np.random.randn(50))\n"
                        "df = pd.DataFrame({'step': range(50), 'value': walk})\n"
                        "df.head()"
                    ),
                },
                {
                    "type": "code",
                    "source": (
                        "import matplotlib.pyplot as plt\n"
                        "plt.plot(df['step'], df['value'])\n"
                        "plt.title('Random walk')\n"
                        "plt.show()"
                    ),
                },
            ],
        },
    }


def _video_step() -> dict[str, Any]:
    return {
        "slug": "video",
        "title": "Видеоурок",
        "step_type": "video",
        "sort_order": 100,
        "xp_reward": 10,
        "estimated_minutes": 5,
        "content": {"url": "", "poster": ""},
    }


def _project_step() -> dict[str, Any]:
    return {
        "slug": "project",
        "title": "Проект: ваш рекомендатель",
        "step_type": "project",
        "sort_order": 110,
        "xp_reward": 100,
        "estimated_minutes": 60,
        "is_graded": True,
        "requires_mentor": True,
        "content": {
            "description": (
                "Возьмите датасет Goodreads, постройте коллаборативную модель (SVD), "
                "оцените её метрикой MAP@10 и сдайте .ipynb с выводами."
            ),
            "rubric": [
                "EDA (распределение рейтингов, sparsity)",
                "Выбор и обоснование модели",
                "Валидация (train/val/test split)",
                "Итоговая метрика и её интерпретация",
            ],
        },
    }


def _all_steps() -> list[dict[str, Any]]:
    return [
        _block_step(),
        _quiz_single_step(),
        _quiz_multi_step(),
        _quiz_text_step(),
        _quiz_match_step(),
        _table_step(),
        _python_step(),
        _sql_step(),
        _notebook_step(),
        _video_step(),
        _project_step(),
    ]


async def _ensure_step(
    db: AsyncSession, lesson_id: int, payload: dict[str, Any],
) -> LMSStep:
    r = await db.execute(
        select(LMSStep).where(
            LMSStep.lesson_id == lesson_id,
            LMSStep.slug == payload["slug"],
        ),
    )
    step = r.scalar_one_or_none()
    if step:
        step.title = payload["title"]
        step.step_type = payload["step_type"]
        step.content = payload["content"]
        step.sort_order = payload["sort_order"]
        step.xp_reward = payload["xp_reward"]
        step.estimated_minutes = payload["estimated_minutes"]
        step.is_graded = payload.get("is_graded", False)
        step.requires_mentor = payload.get("requires_mentor", False)
        return step
    step = LMSStep(lesson_id=lesson_id, **payload)
    db.add(step)
    await db.flush()
    return step


async def seed_pilot(db: AsyncSession) -> dict[str, Any]:
    course = await _get_or_create_course(db)
    module = await _get_or_create_module(db, course.id)
    lesson = await _get_or_create_lesson(db, module.id)
    created: list[str] = []
    for payload in _all_steps():
        step = await _ensure_step(db, lesson.id, payload)
        created.append(step.slug)
    await db.commit()
    return {
        "course_slug": course.slug,
        "course_id": course.id,
        "steps": created,
    }
