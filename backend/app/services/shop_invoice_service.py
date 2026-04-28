"""PDF invoice generator for shop orders (uses fpdf2 + DejaVu Unicode font)."""

from __future__ import annotations

import io
import logging
from datetime import datetime

from fpdf import FPDF
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)

_FONT_DIR = "/usr/share/fonts/truetype/dejavu"
_FONT_REGULAR = f"{_FONT_DIR}/DejaVuSans.ttf"
_FONT_BOLD = f"{_FONT_DIR}/DejaVuSans-Bold.ttf"
_FONT = "DejaVu"

_DARK = (17, 17, 17)
_GREY = (110, 110, 110)
_BORDER = (220, 220, 220)
_WHITE = (255, 255, 255)
_ROW_ALT = (248, 248, 248)

_PAGE_W = 210


class _PDF(FPDF):
    def footer(self) -> None:
        self.set_y(-15)
        self.set_font(_FONT, "", 8)
        self.set_text_color(*_GREY)
        self.cell(
            0, 6,
            f"Trajectory · {datetime.utcnow():%Y-%m-%d}  ·  стр. {self.page_no()}",
            align="C",
        )


def _make_pdf() -> _PDF:
    pdf = _PDF(unit="mm", format="A4")
    pdf.add_font(_FONT, "", _FONT_REGULAR)
    pdf.add_font(_FONT, "B", _FONT_BOLD)
    pdf.set_margins(18, 18, 18)
    pdf.set_auto_page_break(auto=True, margin=20)
    pdf.add_page()
    return pdf


def _draw_header(pdf: _PDF, order: dict) -> None:
    pdf.set_font(_FONT, "B", 22)
    pdf.set_text_color(*_DARK)
    pdf.cell(0, 10, "Trajectory Shop", ln=True)
    pdf.set_font(_FONT, "", 10)
    pdf.set_text_color(*_GREY)
    pdf.cell(0, 5, "Магазин для Pro-подписчиков", ln=True)
    pdf.ln(6)
    pdf.set_draw_color(*_DARK)
    pdf.set_line_width(0.5)
    pdf.line(18, pdf.get_y(), _PAGE_W - 18, pdf.get_y())
    pdf.ln(4)
    pdf.set_font(_FONT, "B", 14)
    pdf.set_text_color(*_DARK)
    pdf.cell(0, 8, f"Счёт № {order['order_number']}", ln=True)
    pdf.set_font(_FONT, "", 10)
    pdf.set_text_color(*_GREY)
    created = order.get("created_at") or datetime.utcnow().isoformat()
    pdf.cell(0, 5, f"Дата: {created[:10]}", ln=True)
    pdf.ln(4)


def _draw_parties(pdf: _PDF, order: dict) -> None:
    pdf.set_font(_FONT, "B", 10)
    pdf.set_text_color(*_DARK)
    pdf.cell(90, 6, "Исполнитель", ln=0)
    pdf.cell(0, 6, "Покупатель", ln=True)
    pdf.set_font(_FONT, "", 10)
    pdf.set_text_color(*_GREY)
    pdf.cell(90, 5, "Trajectory Platform", ln=0)
    pdf.cell(0, 5, order.get("customer_name", "—"), ln=True)
    pdf.cell(90, 5, "https://trajectory.tech", ln=0)
    pdf.cell(0, 5, order.get("customer_email", "—"), ln=True)
    pdf.ln(6)


_COL_NAME = 100
_COL_QTY = 20
_COL_PRICE = 30
_COL_TOTAL = 34


def _draw_items_header(pdf: _PDF) -> None:
    pdf.set_fill_color(*_DARK)
    pdf.set_text_color(*_WHITE)
    pdf.set_font(_FONT, "B", 10)
    pdf.cell(_COL_NAME, 8, "  Наименование", fill=True)
    pdf.cell(_COL_QTY, 8, "Кол-во", align="C", fill=True)
    pdf.cell(_COL_PRICE, 8, "Цена", align="R", fill=True)
    pdf.cell(_COL_TOTAL, 8, "Сумма  ", align="R", fill=True, ln=True)


def _draw_item_row(pdf: _PDF, item: dict, alt: bool) -> None:
    pdf.set_text_color(*_DARK)
    pdf.set_font(_FONT, "", 10)
    if alt:
        pdf.set_fill_color(*_ROW_ALT)
    else:
        pdf.set_fill_color(*_WHITE)
    title = item["product_title"]
    if len(title) > 55:
        title = title[:52] + "…"
    pdf.cell(_COL_NAME, 7, f"  {title}", fill=True)
    pdf.cell(_COL_QTY, 7, str(item["quantity"]), align="C", fill=True)
    pdf.cell(
        _COL_PRICE, 7, _fmt_rub(item["unit_price"]), align="R", fill=True,
    )
    pdf.cell(
        _COL_TOTAL, 7, _fmt_rub(item["total_price"]) + "  ",
        align="R", fill=True, ln=True,
    )


def _fmt_rub(kopecks: int) -> str:
    return f"{kopecks / 100:,.0f} ₽".replace(",", " ")


def _draw_totals(pdf: _PDF, order: dict) -> None:
    pdf.ln(4)
    _total_row(pdf, "Подытог", order["subtotal"], False)
    if order.get("discount_amount"):
        _total_row(pdf, "Скидка", -order["discount_amount"], False)
    if order.get("shipping_cost"):
        _total_row(pdf, "Доставка", order["shipping_cost"], False)
    _total_row(pdf, "Итого", order["total"], True)


def _total_row(pdf: _PDF, label: str, amount: int, emphasize: bool) -> None:
    x = _PAGE_W - 18 - _COL_PRICE - _COL_TOTAL
    pdf.set_x(x)
    pdf.set_font(_FONT, "B" if emphasize else "", 11 if emphasize else 10)
    pdf.set_text_color(*_DARK if emphasize else _GREY)
    pdf.cell(_COL_PRICE, 7, label, align="R")
    pdf.cell(_COL_TOTAL, 7, _fmt_rub(amount) + "  ", align="R", ln=True)


def _draw_footer_notes(pdf: _PDF, order: dict) -> None:
    pdf.ln(10)
    pdf.set_font(_FONT, "", 9)
    pdf.set_text_color(*_GREY)
    status = "Оплачен" if order.get("payment_status") == "paid" else "Ожидает оплаты"
    pdf.cell(0, 5, f"Статус оплаты: {status}", ln=True)
    pdf.cell(0, 5, "Товары продаются Pro-подписчикам по закупочной цене.", ln=True)


async def _fetch_invoice_data(
    db: AsyncSession, user_id: str, order_id: str,
) -> dict | None:
    row = await db.execute(text("""
        SELECT o.id, o.order_number, o.status, o.payment_status,
               o.subtotal, o.discount_amount, o.shipping_cost, o.total,
               o.created_at, u.name AS customer_name, u.email AS customer_email
        FROM shop_orders o
        JOIN users u ON u.id = o.user_id
        WHERE o.id = :oid AND o.user_id = :uid
    """), {"oid": order_id, "uid": user_id})
    r = row.fetchone()
    if not r:
        return None
    items = await db.execute(text("""
        SELECT product_title, quantity, unit_price, total_price
        FROM shop_order_items WHERE order_id = :oid
        ORDER BY id
    """), {"oid": order_id})
    return {
        "id": r.id,
        "order_number": r.order_number,
        "status": r.status,
        "payment_status": r.payment_status,
        "subtotal": r.subtotal,
        "discount_amount": r.discount_amount,
        "shipping_cost": r.shipping_cost,
        "total": r.total,
        "created_at": str(r.created_at) if r.created_at else None,
        "customer_name": r.customer_name,
        "customer_email": r.customer_email,
        "items": [
            {
                "product_title": i.product_title,
                "quantity": i.quantity,
                "unit_price": i.unit_price,
                "total_price": i.total_price,
            }
            for i in items.fetchall()
        ],
    }


async def generate_order_invoice(
    db: AsyncSession, user_id: str, order_id: str,
) -> tuple[bytes, str] | None:
    """Return (pdf_bytes, filename) for the given paid order, or None."""
    order = await _fetch_invoice_data(db, user_id, order_id)
    if not order:
        return None
    pdf = _make_pdf()
    _draw_header(pdf, order)
    _draw_parties(pdf, order)
    _draw_items_header(pdf)
    for idx, item in enumerate(order["items"]):
        _draw_item_row(pdf, item, alt=bool(idx % 2))
    _draw_totals(pdf, order)
    _draw_footer_notes(pdf, order)
    buf = io.BytesIO()
    pdf.output(buf)
    filename = f"invoice-{order['order_number']}.pdf"
    return buf.getvalue(), filename
