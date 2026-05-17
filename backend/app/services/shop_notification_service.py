"""Shop notification service: email + push for order lifecycle events."""

from __future__ import annotations

import asyncio
import logging

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.push_service import send_push_to_user

logger = logging.getLogger(__name__)

_FRONTEND_URL = "https://x-trajectory.ru"


# ── Email wrapper (same visual language as auth/subscription emails) ──

_WRAPPER_START = (
    "<!DOCTYPE html><html lang='ru'><head>"
    "<meta charset='utf-8'>"
    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    "<title>{title}</title></head>"
    "<body style='margin:0;padding:0;background:#f0f0f0;"
    "font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif'>"
    "<table width='100%' cellpadding='0' cellspacing='0'"
    " style='background:#f0f0f0;padding:48px 16px'>"
    "<tr><td align='center'>"
    "<table width='100%' style='max-width:520px;background:#ffffff;"
    "border:2px solid #111111;border-radius:16px;overflow:hidden'>"
    "<tr><td style='background:#ffffff;padding:28px 40px;"
    "border-bottom:2px solid #111111'>"
    "<div style='font-size:22px;font-weight:700;color:#111111;"
    "letter-spacing:-0.5px'>Trajectory Shop</div>"
    "<div style='font-size:12px;color:#555555;margin-top:2px'>"
    "Магазин для Pro-подписчиков</div>"
    "</td></tr>"
    "<tr><td style='padding:36px 40px 32px;border-bottom:2px solid #111111'>"
)

_WRAPPER_END = (
    "</td></tr>"
    "<tr><td style='padding:20px 40px;background:#ffffff;"
    "border-top:2px solid #111111'>"
    "<p style='margin:0;font-size:12px;color:#555555;text-align:center'>"
    "© 2026 Trajectory · Это автоматическое письмо, не отвечайте на него"
    "</p></td></tr>"
    "</table></td></tr></table></body></html>"
)

_INFO_ROW = (
    "<table width='100%' cellpadding='0' cellspacing='0'"
    " style='border-bottom:1px solid #eeeeee'>"
    "<tr>"
    "<td style='font-size:13px;color:#555555;padding:8px 0'>{label}</td>"
    "<td style='font-size:13px;font-weight:600;color:#111111;"
    "text-align:right;padding:8px 0'>{value}</td>"
    "</tr></table>"
)

_INFO_BOX = (
    "<div style='border:2px solid #111111;border-radius:12px;"
    "padding:20px 24px;margin:0 0 24px'>{rows}</div>"
)


def _btn(href: str, label: str) -> str:
    return (
        f"<a href='{href}' style='display:inline-block;background:#111111;"
        f"color:#ffffff;font-size:14px;font-weight:600;padding:12px 28px;"
        f"border-radius:8px;text-decoration:none'>{label}</a>"
    )


def _items_html(items: list[dict]) -> str:
    if not items:
        return ""
    rows = "".join(
        _INFO_ROW.format(
            label=f"{i['product_title']} × {i['quantity']}",
            value=f"{i['total_price'] / 100:.0f} ₽",
        )
        for i in items
    )
    return _INFO_BOX.format(rows=rows)


def _summary_html(info: dict) -> str:
    rows = _INFO_ROW.format(label="Номер заказа", value=info["order_number"])
    rows += _INFO_ROW.format(
        label="Сумма", value=f"{info['total'] / 100:.0f} ₽",
    )
    if info.get("tracking_number"):
        rows += _INFO_ROW.format(
            label="Трек-номер", value=info["tracking_number"],
        )
    return _INFO_BOX.format(rows=rows)


def _wrap(title: str, heading: str, lead: str, body_extra: str) -> str:
    body = (
        f"<p style='margin:0 0 8px;font-size:20px;font-weight:600;"
        f"color:#111111'>{heading}</p>"
        f"<p style='margin:0 0 24px;font-size:14px;color:#555555;"
        f"line-height:1.6'>{lead}</p>"
        f"{body_extra}"
        f"<div style='margin-top:8px'>"
        f"{_btn(f'{_FRONTEND_URL}/shop/orders', 'Мои заказы')}</div>"
    )
    return _WRAPPER_START.format(title=title) + body + _WRAPPER_END


# ── Dispatch helpers ──

def _send_shop_email(to_email: str, subject: str, body_html: str) -> None:
    try:
        from app.services.email_service import _send  # noqa: WPS433
        _send(to_email, subject, body_html)
    except Exception as exc:
        logger.error("Failed to send shop email to %s: %s", to_email, exc)


def _fire_email(info: dict, subject: str, html: str) -> None:
    asyncio.create_task(asyncio.to_thread(
        _send_shop_email, info["email"], subject, html,
    ))


def _fire_push(db: AsyncSession, info: dict, title: str, body: str) -> None:
    asyncio.create_task(send_push_to_user(
        db, info["user_id"],
        title=title, body=body,
        url=f"/shop/orders/{info['id']}",
    ))


# ── Event handlers ──

async def notify_order_created(db: AsyncSession, order_id: str) -> None:
    info = await _get_order_info(db, order_id)
    if not info:
        return
    items = await _get_order_items(db, order_id)
    subject = f"Заказ {info['order_number']} оформлен"
    html = _wrap(
        title=subject,
        heading="Спасибо за заказ!",
        lead=(
            f"Здравствуйте, {info['name']}! Мы получили ваш заказ "
            f"<b>{info['order_number']}</b>. Как только оплата пройдёт, "
            f"мы пришлём подтверждение."
        ),
        body_extra=_items_html(items) + _summary_html(info),
    )
    _fire_email(info, subject, html)


async def notify_order_paid(db: AsyncSession, order_id: str) -> None:
    info = await _get_order_info(db, order_id)
    if not info:
        return
    items = await _get_order_items(db, order_id)
    subject = f"Заказ {info['order_number']} оплачен"
    html = _wrap(
        title=subject,
        heading="Оплата получена",
        lead=(
            f"Здравствуйте, {info['name']}! Ваш заказ "
            f"<b>{info['order_number']}</b> оплачен. "
            f"Мы уже готовим его к отправке."
        ),
        body_extra=_items_html(items) + _summary_html(info),
    )
    _fire_email(info, subject, html)
    _fire_push(
        db, info,
        title="Заказ оплачен",
        body=f"Заказ {info['order_number']} успешно оплачен",
    )


async def notify_order_shipped(db: AsyncSession, order_id: str) -> None:
    info = await _get_order_info(db, order_id)
    if not info:
        return
    subject = f"Заказ {info['order_number']} отправлен"
    tracking = info.get("tracking_number") or "появится в течение дня"
    html = _wrap(
        title=subject,
        heading="Заказ в пути",
        lead=(
            f"Здравствуйте, {info['name']}! Мы передали заказ "
            f"<b>{info['order_number']}</b> в службу доставки. "
            f"Трек-номер: <b>{tracking}</b>."
        ),
        body_extra=_summary_html(info),
    )
    _fire_email(info, subject, html)
    _fire_push(
        db, info,
        title="Заказ отправлен",
        body=f"{info['order_number']} — трек: {tracking}",
    )


async def notify_order_delivered(db: AsyncSession, order_id: str) -> None:
    info = await _get_order_info(db, order_id)
    if not info:
        return
    subject = f"Заказ {info['order_number']} доставлен"
    html = _wrap(
        title=subject,
        heading="Заказ доставлен",
        lead=(
            f"Здравствуйте, {info['name']}! Ваш заказ "
            f"<b>{info['order_number']}</b> доставлен. "
            f"Будем рады вашему отзыву о книгах."
        ),
        body_extra=_summary_html(info),
    )
    _fire_email(info, subject, html)
    _fire_push(
        db, info,
        title="Заказ доставлен",
        body=f"{info['order_number']} — оставьте отзыв",
    )


# ── DB helpers ──

async def _get_order_info(db: AsyncSession, order_id: str) -> dict | None:
    row = await db.execute(text("""
        SELECT o.id, o.order_number, o.total, o.status,
               o.tracking_number, o.user_id, u.email, u.name,
               COALESCE(u.email_order_updates, TRUE) AS wants_email
        FROM shop_orders o
        JOIN users u ON u.id = o.user_id
        WHERE o.id = :oid
    """), {"oid": order_id})
    r = row.fetchone()
    if not r or not r.wants_email:
        return None
    return {
        "id": r.id, "order_number": r.order_number,
        "total": r.total, "status": r.status,
        "tracking_number": r.tracking_number,
        "user_id": r.user_id, "email": r.email, "name": r.name,
    }


# ── Wishlist alerts ──

def _wish_email(title: str, heading: str, lead: str, cta_href: str, cta: str) -> str:
    body = (
        f"<p style='margin:0 0 8px;font-size:20px;font-weight:600;"
        f"color:#111111'>{heading}</p>"
        f"<p style='margin:0 0 24px;font-size:14px;color:#555555;"
        f"line-height:1.6'>{lead}</p>"
        f"<div style='margin-top:8px'>{_btn(cta_href, cta)}</div>"
    )
    return _WRAPPER_START.format(title=title) + body + _WRAPPER_END


_ALLOWED_WISHLIST_FLAGS = {"notify_price_drop", "notify_back_in_stock"}


async def _wishlist_watchers(
    db: AsyncSession, product_id: str, flag_col: str,
) -> list[dict]:
    if flag_col not in _ALLOWED_WISHLIST_FLAGS:
        raise ValueError(f"Invalid flag_col: {flag_col}")
    rows = await db.execute(text(f"""
        SELECT w.user_id, u.email, u.name
        FROM shop_wishlist_items w
        JOIN users u ON u.id = w.user_id
        WHERE w.product_id = :pid
          AND w.{flag_col} = TRUE
          AND COALESCE(u.email_order_updates, TRUE) = TRUE
          AND u.email IS NOT NULL
    """), {"pid": product_id})
    return [
        {"user_id": r.user_id, "email": r.email, "name": r.name or ""}
        for r in rows.fetchall()
    ]


async def _product_summary(db: AsyncSession, product_id: str) -> dict | None:
    row = await db.execute(text("""
        SELECT id, slug, title FROM shop_products WHERE id = :pid
    """), {"pid": product_id})
    r = row.fetchone()
    if not r:
        return None
    return {"id": r.id, "slug": r.slug, "title": r.title}


async def notify_price_drop(
    db: AsyncSession, product_id: str, old_price: int, new_price: int,
) -> None:
    if new_price >= old_price:
        return
    prod = await _product_summary(db, product_id)
    if not prod:
        return
    watchers = await _wishlist_watchers(db, product_id, "notify_price_drop")
    if not watchers:
        return
    subject = f"Цена снижена: {prod['title']}"
    url = f"{_FRONTEND_URL}/shop/product/{prod['slug']}"
    old_rub = f"{old_price / 100:.0f} ₽"
    new_rub = f"{new_price / 100:.0f} ₽"
    for w in watchers:
        name = w["name"] or ""
        greeting = f"Здравствуйте{', ' + name if name else ''}! "
        html = _wish_email(
            title=subject,
            heading="Книга из списка желаний подешевела",
            lead=(
                f"{greeting}<b>{prod['title']}</b> теперь стоит "
                f"<b>{new_rub}</b> вместо {old_rub}. "
                "Успейте, пока действует закупочная цена для Pro."
            ),
            cta_href=url, cta="Открыть в магазине",
        )
        _fire_email(w, subject, html)


async def notify_back_in_stock(
    db: AsyncSession, product_id: str, old_stock: int, new_stock: int,
) -> None:
    if old_stock > 0 or new_stock <= 0:
        return
    prod = await _product_summary(db, product_id)
    if not prod:
        return
    watchers = await _wishlist_watchers(db, product_id, "notify_back_in_stock")
    if not watchers:
        return
    subject = f"В наличии: {prod['title']}"
    url = f"{_FRONTEND_URL}/shop/product/{prod['slug']}"
    for w in watchers:
        name = w["name"] or ""
        greeting = f"Здравствуйте{', ' + name if name else ''}! "
        html = _wish_email(
            title=subject,
            heading="Книга снова в наличии",
            lead=(
                f"{greeting}<b>{prod['title']}</b> из вашего списка желаний "
                "снова доступна. Тираж может закончиться быстро — "
                "рекомендуем оформить заказ сразу."
            ),
            cta_href=url, cta="Открыть в магазине",
        )
        _fire_email(w, subject, html)


async def _get_order_items(db: AsyncSession, order_id: str) -> list[dict]:
    rows = await db.execute(text("""
        SELECT product_title, quantity, total_price
        FROM shop_order_items WHERE order_id = :oid
    """), {"oid": order_id})
    return [
        {
            "product_title": r.product_title,
            "quantity": r.quantity,
            "total_price": r.total_price,
        }
        for r in rows.fetchall()
    ]
