"""Jinja2-based template renderer for multi-channel messages.

Templates are single .j2 files with named ``{% block %}`` sections:
    subject, text, html, slack, telegram

``render(template_name, context, channel_type)`` produces a
``RenderedMessage`` matched to that channel — ``html`` is only included for
email; Slack/Telegram get their dedicated blocks.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape

from app.services.notifications.base import MessageAttachment, RenderedMessage

_TEMPLATES_DIR = Path(__file__).resolve().parent / "templates"


@lru_cache(maxsize=1)
def _env() -> Environment:
    return Environment(
        loader=FileSystemLoader(str(_TEMPLATES_DIR)),
        autoescape=select_autoescape(
            enabled_extensions=("j2",), default_for_string=False,
        ),
        trim_blocks=True,
        lstrip_blocks=True,
    )


def render(
    template_name: str,
    context: dict,
    channel_type: str,
    *,
    attachments: tuple[MessageAttachment, ...] = (),
) -> RenderedMessage:
    """Render the appropriate blocks for ``channel_type``."""
    template = _env().get_template(f"{template_name}.j2")
    module = template.make_module(context)
    blocks = _render_blocks(template, context, module)
    body_key = _body_for(channel_type)
    text = blocks.get(body_key) or blocks.get("text") or ""
    html = blocks.get("html") if channel_type == "email" else None
    return RenderedMessage(
        subject=blocks.get("subject"),
        text=text.strip(),
        html=html.strip() if html else None,
        attachments=attachments,
        extras={"blocks": blocks},
    )


def _render_blocks(template, context: dict, module) -> dict[str, str]:
    block_names = ("subject", "text", "html", "slack", "telegram")
    out: dict[str, str] = {}
    for name in block_names:
        if name in template.blocks:
            out[name] = _render_block(template, name, context, module)
    return out


def _render_block(template, name: str, context: dict, module) -> str:
    ctx = template.new_context(vars=context)
    chunks: list[str] = []
    for chunk in template.blocks[name](ctx):
        chunks.append(chunk)
    return "".join(chunks)


def _body_for(channel_type: str) -> str:
    return {
        "slack": "slack",
        "mattermost": "slack",  # Mattermost mirrors Slack formatting
        "telegram": "telegram",
        "email": "text",
    }.get(channel_type, "text")
