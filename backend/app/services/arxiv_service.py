import re
import xml.etree.ElementTree as _ET

import defusedxml.ElementTree as _safe_ET
import httpx

from app.config import settings

_NS = "http://www.w3.org/2005/Atom"
_API = "https://export.arxiv.org/api/query"
_ID_RE = re.compile(r"\b(\d{4}\.\d{4,5}(?:v\d+)?)\b")

_NORMALIZE_SYSTEM = (
    "You are a research paper search assistant. "
    "Given the user's query (which may contain typos or be approximate), "
    "respond with EXACTLY ONE line in this format:\n"
    "TITLE: <exact paper title>\n"
    "If you are confident about the arXiv ID, add a second line:\n"
    "ID: <arxiv_id>\n"
    "Do not add any other text. If unsure, still provide your best guess for TITLE."
)


def parse_arxiv_command(text: str) -> str | None:
    """Return the query if text is an @arxiv command, else None."""
    stripped = text.strip()
    if stripped.lower().startswith("@arxiv "):
        q = stripped[7:].strip()
        return q if q else None
    return None


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def _format_result(entry: _ET.Element) -> str:
    title = _clean(entry.findtext(f"{{{_NS}}}title") or "—")
    summary = _clean(entry.findtext(f"{{{_NS}}}summary") or "—")
    if len(summary) > 600:
        summary = summary[:600].rstrip() + "…"

    authors = [
        a.findtext(f"{{{_NS}}}name") or ""
        for a in entry.findall(f"{{{_NS}}}author")
    ]
    authors_str = ", ".join(authors[:4])
    if len(authors) > 4:
        authors_str += f" и ещё {len(authors) - 4}"

    pdf_url = ""
    for link in entry.findall(f"{{{_NS}}}link"):
        if link.attrib.get("title") == "pdf":
            pdf_url = link.attrib.get("href", "")
            break

    lines = [
        f"**{title}**",
        f"*{authors_str}*",
        "",
        summary,
    ]
    if pdf_url:
        lines += ["", f"[📄 PDF]({pdf_url})"]
    return "\n".join(lines)


async def _normalize_with_deepseek(query: str) -> tuple[str, str | None]:
    """Ask DeepSeek to fix typos and return (clean_title, arxiv_id_or_None)."""
    if not settings.deepseek_api_key:
        return query, None
    payload = {
        "model": "deepseek-chat",
        "messages": [
            {"role": "system", "content": _NORMALIZE_SYSTEM},
            {"role": "user", "content": query},
        ],
        "max_tokens": 80,
        "temperature": 0.0,
    }
    headers = {
        "Authorization": f"Bearer {settings.deepseek_api_key}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(
                f"{settings.deepseek_base_url}/chat/completions",
                json=payload, headers=headers,
            )
            resp.raise_for_status()
            text = resp.json()["choices"][0]["message"]["content"].strip()
    except Exception:
        return query, None

    title = query
    arxiv_id = None
    for line in text.splitlines():
        if line.startswith("TITLE:"):
            title = line[6:].strip() or query
        elif line.startswith("ID:"):
            arxiv_id = line[3:].strip() or None
    return title, arxiv_id


async def _arxiv_by_id(arxiv_id: str) -> httpx.Response | None:
    """Fetch a single arXiv entry by its ID."""
    clean_id = _ID_RE.search(arxiv_id)
    if not clean_id:
        return None
    params = {"id_list": clean_id.group(1), "max_results": 1}
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(_API, params=params)
            resp.raise_for_status()
            return resp
    except Exception:
        return None


async def _arxiv_request(query: str, field: str) -> httpx.Response | None:
    params = {
        "search_query": f"{field}:{query}",
        "max_results": 1,
        "sortBy": "relevance",
        "sortOrder": "descending",
    }
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(_API, params=params)
            resp.raise_for_status()
            return resp
    except Exception:
        return None


def _parse_entries(xml_text: str) -> list[_ET.Element]:
    try:
        root = _safe_ET.fromstring(xml_text)
        return root.findall(f"{{{_NS}}}entry")
    except _ET.ParseError:
        return []


async def search_arxiv(query: str) -> str:
    """Normalize query via DeepSeek, then search arXiv by title with all-fields fallback."""
    clean_title, arxiv_id = await _normalize_with_deepseek(query)

    if arxiv_id:
        resp = await _arxiv_by_id(arxiv_id)
        if resp:
            entries = _parse_entries(resp.text)
            if entries:
                return _format_result(entries[0])

    resp = await _arxiv_request(clean_title, "ti")
    if resp is None:
        return "Не удалось обратиться к arXiv. Попробуйте позже."
    entries = _parse_entries(resp.text)

    if not entries:
        resp2 = await _arxiv_request(clean_title, "all")
        if resp2 is None:
            return f"По запросу **{query}** ничего не найдено на arXiv."
        entries = _parse_entries(resp2.text)
        if not entries:
            return f"По запросу **{query}** ничего не найдено на arXiv."

    return _format_result(entries[0])


