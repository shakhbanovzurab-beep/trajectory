"""PDF report generator for interview sessions.

Uses fpdf2 with a Unicode TTF font (DejaVu) so that both Latin and Cyrillic
text render correctly. All Helvetica references have been replaced.
"""

from __future__ import annotations

import io
import logging
from datetime import datetime
from typing import Any, Dict, List

from fpdf import FPDF

logger = logging.getLogger(__name__)

# System font paths (installed via fonts-dejavu-core)
_FONT_DIR = "/usr/share/fonts/truetype/dejavu"
_FONT_REGULAR = f"{_FONT_DIR}/DejaVuSans.ttf"
_FONT_BOLD = f"{_FONT_DIR}/DejaVuSans-Bold.ttf"
_FONT_ITALIC = f"{_FONT_DIR}/DejaVuSans.ttf"  # Oblique not in slim package
_FONT_FAMILY = "DejaVu"

# Colour palette (R, G, B)
_DARK = (15, 23, 42)
_ACCENT = (99, 102, 241)
_LIGHT_BG = (241, 245, 249)
_GREEN = (34, 197, 94)
_YELLOW = (234, 179, 8)
_RED = (239, 68, 68)
_GREY = (148, 163, 184)
_WHITE = (255, 255, 255)
_BAR_BG = (226, 232, 240)


def _score_colour(score: float) -> tuple[int, int, int]:
    if score >= 7:
        return _GREEN
    if score >= 5:
        return _YELLOW
    return _RED


def _grade_label(score: float, language: str) -> str:
    if score >= 8.5:
        return "Excellent" if language == "en" else "Отлично"
    if score >= 7.0:
        return "Good" if language == "en" else "Хорошо"
    if score >= 5.0:
        return "Satisfactory" if language == "en" else "Удовлетворительно"
    return "Needs improvement" if language == "en" else "Требует доработки"


class _PDF(FPDF):
    """Custom FPDF subclass with DejaVu Unicode font."""

    def header(self) -> None:
        pass

    def footer(self) -> None:
        self.set_y(-12)
        self.set_font(_FONT_FAMILY, "I", 8)
        self.set_text_color(*_GREY)
        self.cell(0, 6, f"Trajectory Interview Report  |  Page {self.page_no()}", align="C")


def _register_fonts(pdf: _PDF) -> None:
    pdf.add_font(_FONT_FAMILY, "", _FONT_REGULAR)
    pdf.add_font(_FONT_FAMILY, "B", _FONT_BOLD)
    pdf.add_font(_FONT_FAMILY, "I", _FONT_ITALIC)


# ---------------------------------------------------------------------------
# Section builders
# ---------------------------------------------------------------------------


def _draw_header(pdf: _PDF, direction: str, language: str, created_at: str) -> None:
    pdf.set_fill_color(*_DARK)
    pdf.rect(0, 0, 210, 36, "F")
    pdf.set_y(8)
    pdf.set_font(_FONT_FAMILY, "B", 20)
    pdf.set_text_color(*_WHITE)
    title = "Interview Report" if language == "en" else "Отчёт о собеседовании"
    pdf.cell(0, 10, title, ln=True, align="C")
    pdf.set_font(_FONT_FAMILY, "", 11)
    pdf.set_text_color(180, 190, 210)
    pdf.cell(0, 8, f"{direction}  |  {created_at}", ln=True, align="C")
    pdf.ln(8)


def _draw_score_block(pdf: _PDF, feedback: Dict[str, Any], language: str) -> None:
    score = feedback.get("overall_score", 0.0)
    level = feedback.get("overall_level", "—")
    grade = _grade_label(score, language)
    colour = _score_colour(score)

    pdf.set_fill_color(*_LIGHT_BG)
    pdf.set_draw_color(*_LIGHT_BG)
    pdf.rect(14, pdf.get_y(), 182, 36, "F")

    y_start = pdf.get_y() + 4
    pdf.set_xy(20, y_start)
    pdf.set_font(_FONT_FAMILY, "B", 36)
    pdf.set_text_color(*colour)
    pdf.cell(50, 16, f"{score:.1f}", align="C")

    pdf.set_xy(72, y_start)
    pdf.set_font(_FONT_FAMILY, "B", 14)
    pdf.set_text_color(*_DARK)
    pdf.cell(0, 8, f"{level}  —  {grade}", ln=True)

    summary = feedback.get("summary", "")
    pdf.set_xy(72, y_start + 10)
    pdf.set_font(_FONT_FAMILY, "", 10)
    pdf.set_text_color(60, 60, 80)
    pdf.multi_cell(118, 5, summary)
    pdf.ln(6)


def _draw_skill_bars(
    pdf: _PDF, skill_scores: List[Dict[str, Any]], language: str
) -> None:
    heading = "Skill Breakdown" if language == "en" else "Оценка навыков"
    _section_heading(pdf, heading)
    for skill in skill_scores:
        name = skill.get("name", "")
        score = float(skill.get("score", 0))
        _draw_bar(pdf, name, score)
    pdf.ln(4)


def _draw_bar(pdf: _PDF, label: str, score: float) -> None:
    bar_x, bar_w, bar_h = 80, 110, 5
    y = pdf.get_y()
    colour = _score_colour(score)

    pdf.set_font(_FONT_FAMILY, "", 9)
    pdf.set_text_color(*_DARK)
    pdf.set_xy(14, y)
    pdf.cell(64, bar_h + 2, label)

    pdf.set_fill_color(*_BAR_BG)
    pdf.rect(bar_x, y + 1, bar_w, bar_h, "F")

    filled = max(2, bar_w * score / 10)
    pdf.set_fill_color(*colour)
    pdf.rect(bar_x, y + 1, filled, bar_h, "F")

    pdf.set_xy(bar_x + bar_w + 3, y)
    pdf.set_font(_FONT_FAMILY, "B", 9)
    pdf.set_text_color(*colour)
    pdf.cell(12, bar_h + 2, f"{score:.1f}")
    pdf.ln(bar_h + 4)


def _section_heading(pdf: _PDF, text: str) -> None:
    pdf.set_font(_FONT_FAMILY, "B", 12)
    pdf.set_text_color(*_ACCENT)
    pdf.cell(0, 8, text, ln=True)
    pdf.set_draw_color(*_ACCENT)
    pdf.set_line_width(0.5)
    x = 14
    pdf.line(x, pdf.get_y(), x + 182, pdf.get_y())
    pdf.ln(3)


def _draw_bullet_list(
    pdf: _PDF, heading: str, items: List[str], colour: tuple[int, int, int]
) -> None:
    _section_heading(pdf, heading)
    pdf.set_font(_FONT_FAMILY, "", 10)
    pdf.set_text_color(*_DARK)
    for item in items:
        y = pdf.get_y()
        pdf.set_fill_color(*colour)
        pdf.circle(18, y + 2.5, 1.5, "F")
        pdf.set_xy(22, y)
        pdf.multi_cell(174, 5, item)
    pdf.ln(4)


def _draw_recommendations(pdf: _PDF, items: List[str], language: str) -> None:
    heading = "Recommendations" if language == "en" else "Рекомендации"
    _section_heading(pdf, heading)
    pdf.set_font(_FONT_FAMILY, "", 10)
    pdf.set_text_color(*_DARK)
    for i, item in enumerate(items, 1):
        y = pdf.get_y()
        pdf.set_fill_color(*_ACCENT)
        pdf.set_font(_FONT_FAMILY, "B", 9)
        pdf.set_text_color(*_WHITE)
        pdf.set_xy(14, y)
        pdf.cell(7, 6, str(i), align="C", fill=True)
        pdf.set_font(_FONT_FAMILY, "", 10)
        pdf.set_text_color(*_DARK)
        pdf.set_xy(24, y)
        pdf.multi_cell(172, 5, item)
    pdf.ln(4)


# ---------------------------------------------------------------------------
# Public interface
# ---------------------------------------------------------------------------


def generate_pdf_report(
    session_id: str,
    direction: str,
    language: str,
    feedback: Dict[str, Any],
    candidate_name: str,
    created_at: datetime,
) -> bytes:
    """Generate a PDF report and return its bytes."""
    pdf = _PDF(orientation="P", unit="mm", format="A4")
    _register_fonts(pdf)
    pdf.set_auto_page_break(auto=True, margin=14)
    pdf.add_page()
    pdf.set_margins(14, 14, 14)

    created_str = created_at.strftime("%Y-%m-%d %H:%M")
    direction_label = direction.replace("_", " ").title()

    _draw_header(pdf, f"{direction_label}  |  {candidate_name}", language, created_str)
    _draw_score_block(pdf, feedback, language)

    skill_scores = feedback.get("skill_scores", [])
    if skill_scores:
        _draw_skill_bars(pdf, skill_scores, language)

    strengths = feedback.get("strengths", [])
    if strengths:
        heading = "Strengths" if language == "en" else "Сильные стороны"
        _draw_bullet_list(pdf, heading, strengths, _GREEN)

    weaknesses = feedback.get("weaknesses", [])
    if weaknesses:
        heading = "Areas for improvement" if language == "en" else "Зоны роста"
        _draw_bullet_list(pdf, heading, weaknesses, _RED)

    recs = feedback.get("recommendations", [])
    if recs:
        _draw_recommendations(pdf, recs, language)

    buf = io.BytesIO()
    pdf.output(buf)
    return buf.getvalue()
