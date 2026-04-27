"""HTML parsers for datasciencejobs.com listing and detail pages."""

import logging
import re
from datetime import datetime, timedelta

from bs4 import BeautifulSoup, Tag

logger = logging.getLogger(__name__)

# ── Experience mapping ──────────────────────────────────────

_EXP_PATTERNS: list[tuple[str, str]] = [
    (r"(?:intern|junior|entry[\s-]level|0[\s-]?[–\-]?\s?1\s*year)", "noExperience"),
    (r"(?:1[\s-]?[–\-]\s?3\s*year|mid[\s-]?level|associate)", "between1And3"),
    (r"(?:3[\s-]?[–\-]\s?6\s*year|senior|lead|staff)", "between3And6"),
    (r"(?:(?:6|7|8|9|10)\+?\s*year|principal|director|head\s+of|vp\b)", "moreThan6"),
]


def _guess_experience(title: str, text: str) -> str:
    combined = f"{title} {text}".lower()
    for pattern, exp in _EXP_PATTERNS:
        if re.search(pattern, combined):
            return exp
    return "between1And3"


# ── Salary parsing ──────────────────────────────────────────

_SALARY_RE = re.compile(
    r"\$\s?([\d,]+(?:\.\d+)?)\s*[kK]?"
    r"(?:\s*[-–—]\s*\$?\s*([\d,]+(?:\.\d+)?)\s*[kK]?)?",
)


def _parse_salary(text: str) -> tuple[int | None, int | None]:
    m = _SALARY_RE.search(text)
    if not m:
        return None, None
    lo = m.group(1).replace(",", "")
    hi = m.group(2).replace(",", "") if m.group(2) else None
    lo_f = float(lo)
    hi_f = float(hi) if hi else None
    # Detect "k" suffix (e.g. $120k)
    after_lo = text[m.end(1): m.end(1) + 2].lower()
    if "k" in after_lo or lo_f < 1_000:
        lo_f *= 1_000
        if hi_f and hi_f < 1_000:
            hi_f *= 1_000
    return int(lo_f), int(hi_f) if hi_f else None


# ── Date parsing ────────────────────────────────────────────

_RELATIVE_RE = re.compile(r"(\d+)\s*(day|hour|week|month)s?\s*ago", re.I)


def _parse_date(text: str) -> datetime:
    text = text.strip().lower()
    m = _RELATIVE_RE.search(text)
    if m:
        n, unit = int(m.group(1)), m.group(2)
        delta = {
            "hour": timedelta(hours=n),
            "day": timedelta(days=n),
            "week": timedelta(weeks=n),
            "month": timedelta(days=n * 30),
        }.get(unit, timedelta())
        return datetime.utcnow() - delta
    # Try common formats
    for fmt in ("%b %d, %Y", "%B %d, %Y", "%Y-%m-%d", "%d %b %Y"):
        try:
            return datetime.strptime(text.strip(), fmt)
        except ValueError:
            continue
    return datetime.utcnow()


# ── Listing page parser ─────────────────────────────────────


def parse_listing_page(html: str) -> list[dict]:
    """Extract job stubs from a DSJ category listing page.

    Returns list of dicts with keys: path, title, company, location, date_text,
    salary_text, tags.
    """
    soup = BeautifulSoup(html, "html.parser")
    jobs: list[dict] = []

    # Strategy: find all <a> tags whose href matches /jobs/... pattern
    # DSJ typically wraps each job card in an <a> or has <a> with job URL
    job_links = _find_job_links(soup)
    for link_tag, container in job_links:
        href = link_tag.get("href", "")
        if not href or "/jobs/" not in href:
            continue
        title = _extract_title(link_tag, container)
        if not title:
            continue
        company = _extract_field(container, ["company", "employer", "org"])
        location = _extract_field(container, ["location", "loc", "place", "city"])
        date_text = _extract_field(container, ["date", "time", "posted", "ago"])
        salary_text = _extract_field(container, ["salary", "pay", "compensation"])
        tags = _extract_tags(container)

        jobs.append({
            "path": href if href.startswith("/") else "/" + href.split(".com", 1)[-1],
            "title": title.strip(),
            "company": (company or "").strip(),
            "location": (location or "").strip(),
            "date_text": (date_text or "").strip(),
            "salary_text": (salary_text or "").strip(),
            "tags": tags,
        })
    return jobs


def _find_job_links(soup: BeautifulSoup) -> list[tuple[Tag, Tag]]:
    """Find (link_tag, container) pairs for job cards."""
    results: list[tuple[Tag, Tag]] = []
    seen_hrefs: set[str] = set()

    # Primary: find all links to /jobs/
    for a_tag in soup.find_all("a", href=re.compile(r"/jobs/[a-z0-9]")):
        href = a_tag.get("href", "")
        if href in seen_hrefs:
            continue
        seen_hrefs.add(href)
        # Walk up to find card container (typically a parent div/article/li)
        container = a_tag
        for _ in range(5):
            parent = container.parent
            if parent and parent.name in ("div", "article", "li", "section"):
                container = parent
            else:
                break
        results.append((a_tag, container))
    return results


def _extract_title(link_tag: Tag, container: Tag) -> str:
    # Title is usually the link text or an h2/h3 inside the container
    for heading in container.find_all(["h1", "h2", "h3", "h4"]):
        text = heading.get_text(strip=True)
        if text and len(text) > 3:
            return text
    text = link_tag.get_text(strip=True)
    if text and len(text) > 3:
        return text
    return ""


def _extract_field(container: Tag, keywords: list[str]) -> str | None:
    """Find text in container that likely matches a field by class/attribute hints."""
    for el in container.find_all(True):
        cls_str = " ".join(el.get("class", [])).lower()
        for kw in keywords:
            if kw in cls_str:
                return el.get_text(strip=True)

    # Fallback: check data attributes or aria labels
    for el in container.find_all(True):
        attrs_str = " ".join(str(v) for v in el.attrs.values() if isinstance(v, str)).lower()
        for kw in keywords:
            if kw in attrs_str:
                return el.get_text(strip=True)

    # Fallback: look for text patterns
    full_text = container.get_text(" ", strip=True)
    for kw in keywords:
        if kw == "ago" and "ago" in full_text.lower():
            m = re.search(r"\d+\s*(?:day|hour|week|month)s?\s*ago", full_text, re.I)
            if m:
                return m.group()
    return None


def _extract_tags(container: Tag) -> list[str]:
    """Extract skill/category tags from badge-like elements."""
    tags: list[str] = []
    for el in container.find_all(["span", "a", "div"]):
        cls = " ".join(el.get("class", [])).lower()
        if any(kw in cls for kw in ("tag", "badge", "chip", "label", "skill", "category")):
            text = el.get_text(strip=True)
            if text and 2 < len(text) < 50:
                tags.append(text)
    return tags


def has_next_page(html: str) -> bool:
    """Check if a listing page has a next/more page link."""
    soup = BeautifulSoup(html, "html.parser")
    # Look for "next" pagination link
    for a_tag in soup.find_all("a"):
        text = a_tag.get_text(strip=True).lower()
        cls = " ".join(a_tag.get("class", [])).lower()
        href = a_tag.get("href", "")
        if any(kw in text for kw in ("next", "→", "›", "»")):
            return True
        if "next" in cls and href:
            return True
    return False


# ── Detail page parser ──────────────────────────────────────


def _is_expired(soup: BeautifulSoup) -> bool:
    """Check if the job page shows an expired/filled notice."""
    text = soup.get_text(" ", strip=True).lower()
    expired_phrases = [
        "has been filled or has expired",
        "position has been filled",
        "job has expired",
        "no longer available",
        "this job is no longer",
    ]
    return any(phrase in text for phrase in expired_phrases)


def _is_dsj_host(href: str) -> bool:
    """Check if the URL host belongs to datasciencejobs.com."""
    from urllib.parse import urlparse
    host = urlparse(href).hostname or ""
    return "datasciencejobs.com" in host


def _extract_apply_url(soup: BeautifulSoup) -> str | None:
    """Extract the external apply/source URL from the detail page."""
    for a_tag in soup.find_all("a", href=True):
        href = a_tag.get("href", "")
        text = a_tag.get_text(strip=True).lower()
        cls = " ".join(a_tag.get("class", [])).lower()
        is_apply = any(kw in text for kw in ("apply", "apply now", "apply for"))
        is_apply_cls = any(kw in cls for kw in ("apply", "btn-apply", "job-apply"))
        if (is_apply or is_apply_cls) and href.startswith("http"):
            if not _is_dsj_host(href):
                return href
    # Fallback: look for "original posting" or "source" links
    for a_tag in soup.find_all("a", href=True):
        href = a_tag.get("href", "")
        text = a_tag.get_text(strip=True).lower()
        if any(kw in text for kw in ("original", "source", "view on")) and href.startswith("http"):
            if not _is_dsj_host(href):
                return href
    return None


def parse_job_detail(html: str) -> dict | None:
    """Parse a DSJ job detail page into structured data.

    Returns dict with: title, company, location, description, salary_from,
    salary_to, key_skills, experience, published_at, apply_url.
    Returns None for expired/filled vacancies.
    """
    soup = BeautifulSoup(html, "html.parser")

    if _is_expired(soup):
        return None

    title = _detail_title(soup)
    if not title:
        return None

    company = _detail_company(soup)
    location = _detail_location(soup)
    description = _detail_description(soup)
    salary_text = _detail_salary_text(soup)
    salary_from, salary_to = _parse_salary(salary_text) if salary_text else (None, None)
    skills = _detail_skills(soup)
    date_text = _detail_date(soup)
    published_at = _parse_date(date_text) if date_text else datetime.utcnow()
    experience = _guess_experience(title, description or "")

    apply_url = _extract_apply_url(soup)

    return {
        "title": title,
        "company": company or "Unknown",
        "location": location or "Remote",
        "description": description or "",
        "salary_from": salary_from,
        "salary_to": salary_to,
        "key_skills": skills,
        "experience": experience,
        "published_at": published_at,
        "apply_url": apply_url,
    }


def _detail_title(soup: BeautifulSoup) -> str:
    for tag in soup.find_all(["h1"]):
        text = tag.get_text(strip=True)
        if text and len(text) > 3:
            return text
    og = soup.find("meta", property="og:title")
    if og and og.get("content"):
        return og["content"]
    return ""


def _detail_company(soup: BeautifulSoup) -> str:
    # Look for company in common patterns
    for el in soup.find_all(True):
        cls = " ".join(el.get("class", [])).lower()
        if any(kw in cls for kw in ("company", "employer", "org-name")):
            text = el.get_text(strip=True)
            if text:
                return text
    # Try "at Company" pattern in title
    title_el = soup.find("h1")
    if title_el:
        title = title_el.get_text(strip=True)
        m = re.search(r"\bat\s+(.+?)(?:,|\s*$)", title)
        if m:
            return m.group(1).strip()
    return ""


def _detail_location(soup: BeautifulSoup) -> str:
    for el in soup.find_all(True):
        cls = " ".join(el.get("class", [])).lower()
        if any(kw in cls for kw in ("location", "place", "city", "geo")):
            text = el.get_text(strip=True)
            if text and len(text) < 200:
                return text
    return ""


def _detail_description(soup: BeautifulSoup) -> str:
    # Look for main content area
    for selector in [
        {"class_": re.compile(r"description|content|details|body|job-desc", re.I)},
        {"id": re.compile(r"description|content|details|job-desc", re.I)},
    ]:
        el = soup.find(["div", "section", "article"], **selector)
        if el:
            html_str = str(el)
            if len(html_str) > 100:
                return html_str
    # Fallback: find the largest text block
    main = soup.find("main") or soup.find("article") or soup.body
    if main:
        divs = main.find_all("div", recursive=False)
        best = max(divs, key=lambda d: len(d.get_text()), default=None)
        if best and len(best.get_text()) > 200:
            return str(best)
    return ""


def _detail_salary_text(soup: BeautifulSoup) -> str:
    full = soup.get_text(" ", strip=True)
    m = _SALARY_RE.search(full)
    return m.group() if m else ""


def _detail_skills(soup: BeautifulSoup) -> list[str]:
    skills: list[str] = []
    for el in soup.find_all("a"):
        cls = " ".join(el.get("class", [])).lower()
        if any(kw in cls for kw in ("tag", "badge", "chip", "skill", "tech")):
            text = el.get_text(strip=True)
            if text and 1 < len(text) < 50 and text not in skills:
                skills.append(text)
    return skills[:30]


def _detail_date(soup: BeautifulSoup) -> str:
    for el in soup.find_all(True):
        cls = " ".join(el.get("class", [])).lower()
        if any(kw in cls for kw in ("date", "time", "posted")):
            text = el.get_text(strip=True)
            if text:
                return text
    # Fallback: search for "ago" pattern
    full = soup.get_text(" ", strip=True)
    m = re.search(r"\d+\s*(?:day|hour|week|month)s?\s*ago", full, re.I)
    return m.group() if m else ""
