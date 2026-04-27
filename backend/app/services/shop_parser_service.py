"""Book parser service for scraping publisher websites."""

from __future__ import annotations

import asyncio
import io
import logging
import re
import uuid
from dataclasses import dataclass, field

import httpx
from bs4 import BeautifulSoup
from fpdf import FPDF
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.shop import ShopProduct, ShopProductImage

logger = logging.getLogger(__name__)

_USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)

_TRANSLIT_MAP = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e",
    "ё": "yo", "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k",
    "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r",
    "с": "s", "т": "t", "у": "u", "ф": "f", "х": "kh", "ц": "ts",
    "ч": "ch", "ш": "sh", "щ": "shch", "ъ": "", "ы": "y", "ь": "",
    "э": "e", "ю": "yu", "я": "ya",
}

SUPPORTED_DOMAINS = {"piter.com", "dmkpress.com", "bhv.ru", "alpinabook.ru", "eksmo.ru"}


@dataclass
class ParsedBook:
    """Parsed book data from publisher website."""

    title: str
    authors: str
    isbn: str
    description: str
    price: int
    compare_at_price: int | None
    cover_image_url: str
    toc_image_urls: list[str] = field(default_factory=list)
    preview_image_urls: list[str] = field(default_factory=list)
    metadata: dict = field(default_factory=dict)
    source_url: str = ""


# ── HTTP helpers ─────────────────────────────────────────────


async def _fetch_page(url: str) -> BeautifulSoup:
    """Fetch a page and return parsed BeautifulSoup."""
    async with httpx.AsyncClient(
        timeout=30, follow_redirects=True,
        headers={"User-Agent": _USER_AGENT},
    ) as client:
        resp = await client.get(url)
        resp.raise_for_status()
    return BeautifulSoup(resp.text, "html.parser")


async def _download_image(client: httpx.AsyncClient, url: str) -> bytes | None:
    """Download a single image, return None on failure."""
    try:
        resp = await client.get(url)
        resp.raise_for_status()
        return resp.content
    except httpx.HTTPError:
        logger.warning("Failed to download image: %s", url)
        return None


async def _download_images_batch(urls: list[str]) -> list[bytes]:
    """Download images concurrently with rate limiting."""
    sem = asyncio.Semaphore(5)

    async def _get(client: httpx.AsyncClient, url: str) -> bytes | None:
        async with sem:
            return await _download_image(client, url)

    async with httpx.AsyncClient(
        timeout=30, headers={"User-Agent": _USER_AGENT},
    ) as client:
        results = await asyncio.gather(*[_get(client, u) for u in urls])
    return [r for r in results if r is not None]


# ── Piter.com parser ────────────────────────────────────────


def _parse_piter_title(soup: BeautifulSoup) -> str:
    h1 = soup.find("h1")
    return h1.get_text(strip=True) if h1 else ""


def _parse_piter_authors(soup: BeautifulSoup) -> str:
    tag = soup.find("p", class_="author")
    if not tag:
        return ""
    spans = tag.find_all("span")
    names = [s.get_text(strip=True) for s in spans if s.get_text(strip=True)]
    return ", ".join(names)


def _parse_piter_price(soup: BeautifulSoup) -> tuple[int, int | None]:
    """Extract paper price and ebook price in kopecks."""
    prices = soup.find_all("div", class_="price")
    paper_price = 0
    ebook_price = None
    for i, tag in enumerate(prices):
        text = tag.get_text(strip=True)
        digits = re.sub(r"[^\d]", "", text)
        if digits:
            val = int(digits) * 100
            if i == 0:
                paper_price = val
            elif i == 1:
                ebook_price = val
    return paper_price, ebook_price


def _parse_piter_isbn(soup: BeautifulSoup) -> str:
    params = soup.find("div", class_="params")
    if not params:
        return ""
    return _extract_param(params, "ISBN:")


def _parse_piter_cover_url(soup: BeautifulSoup) -> str:
    img = soup.find("img", class_="coverProduct")
    if img and img.get("src"):
        return img["src"]
    og = soup.find("meta", property="og:image")
    if og and og.get("content"):
        return og["content"]
    return ""


def _parse_piter_gallery_urls(soup: BeautifulSoup, key: str) -> list[str]:
    """Extract image URLs from data-fancybox gallery."""
    links = soup.find_all("a", attrs={"data-fancybox": key})
    urls = []
    for link in links:
        href = link.get("href", "")
        if href and href.startswith("http"):
            urls.append(href)
    return urls


def _extract_param(params_div: BeautifulSoup, label: str) -> str:
    """Extract a parameter value by its label from the params block."""
    for li in params_div.find_all("li"):
        spans = li.find_all("span")
        if len(spans) >= 2 and label in spans[0].get_text():
            return spans[1].get_text(strip=True)
    return ""


def _parse_piter_metadata(soup: BeautifulSoup) -> dict:
    """Extract book metadata (pages, year, weight, etc.)."""
    params = soup.find("div", class_="params")
    if not params:
        return {}
    return {
        "pages": _extract_param(params, "Страниц:"),
        "year": _extract_param(params, "Год:"),
        "weight": _extract_param(params, "Вес:"),
        "cover_type": _extract_param(params, "Обложка:"),
        "format": _extract_param(params, "Формат:"),
        "theme": _extract_param(params, "Тема:"),
        "publisher": "Питер",
        "language": "ru",
    }


def _parse_piter_description(soup: BeautifulSoup) -> str:
    tab = soup.find("div", id="tab-1")
    if tab:
        return tab.get_text(strip=True)
    meta = soup.find("meta", attrs={"name": "description"})
    if meta and meta.get("content"):
        return meta["content"]
    return ""


async def parse_piter(url: str) -> ParsedBook:
    """Parse a piter.com product page into ParsedBook."""
    soup = await _fetch_page(url)
    title = _parse_piter_title(soup)
    if not title:
        raise ValueError(f"Could not parse title from {url}")

    price, ebook_price = _parse_piter_price(soup)
    description = _parse_piter_description(soup)

    return ParsedBook(
        title=title,
        authors=_parse_piter_authors(soup),
        isbn=_parse_piter_isbn(soup),
        description=description,
        price=price,
        compare_at_price=ebook_price,
        cover_image_url=_parse_piter_cover_url(soup),
        toc_image_urls=_parse_piter_gallery_urls(soup, "Oglavlenie"),
        preview_image_urls=_parse_piter_gallery_urls(soup, "Otryvok"),
        metadata=_parse_piter_metadata(soup),
        source_url=url,
    )


# ── DMK Press parser ─────────────────────────────────────────


def _dmk_extract_field(info_div, label: str) -> str:
    """Extract a field value from DMK Press inline text format."""
    text = info_div.decode_contents()
    pattern = re.escape(label) + r"\s*<span[^>]*>(.*?)</span>"
    match = re.search(pattern, text, re.DOTALL)
    if match:
        inner = BeautifulSoup(match.group(1), "html.parser")
        return inner.get_text(strip=True)
    return ""


def _parse_dmk_title(soup: BeautifulSoup) -> str:
    h1 = soup.find("h1")
    return h1.get_text(strip=True) if h1 else ""


def _parse_dmk_authors(info_div) -> str:
    """Extract author names from DMK inline format."""
    authors = _dmk_extract_field(info_div, "Автор:")
    translator = _dmk_extract_field(info_div, "Перевод:")
    if translator:
        return f"{authors} (перевод: {translator})"
    return authors


def _parse_dmk_price(soup: BeautifulSoup) -> tuple[int, int | None]:
    """Extract paper and PDF prices from Schema.org markup."""
    qv = soup.find("div", id="quickViewContent")
    if not qv:
        return 0, None
    prices = qv.find_all("span", itemprop="price")
    paper = int(prices[0].text.strip()) * 100 if prices else 0
    pdf = int(prices[1].text.strip()) * 100 if len(prices) > 1 else None
    return paper, pdf


def _parse_dmk_cover_url(soup: BeautifulSoup) -> str:
    og = soup.find("meta", property="og:image")
    if og and og.get("content"):
        url = og["content"]
        return url.replace("http://", "https://")
    return ""


def _parse_dmk_preview_pdf_url(soup: BeautifulSoup) -> str:
    """Find the direct PDF link for table of contents."""
    for link in soup.find_all("a", href=True):
        href = link["href"]
        if "/files/PDF/" in href and href.endswith(".pdf"):
            if not href.startswith("http"):
                return f"https://dmkpress.com{href}"
            return href
    return ""


def _parse_dmk_description(soup: BeautifulSoup) -> str:
    card_note = soup.find("div", class_="card-note")
    if card_note:
        text = card_note.get_text(strip=True)
        if text.startswith("Аннотация"):
            text = text[len("Аннотация"):]
        return text.strip()
    meta = soup.find("meta", attrs={"name": "description"})
    if meta and meta.get("content"):
        return meta["content"]
    return ""


def _parse_dmk_metadata(info_div, soup: BeautifulSoup) -> dict:
    """Extract metadata from DMK Press inline fields."""
    isbn_match = re.search(r"978-\d-\d{2,5}-\d{2,5}-\d", str(soup))
    return {
        "pages": _dmk_extract_field(info_div, "Объем, стр:"),
        "year": _dmk_extract_field(info_div, "Дата выхода:"),
        "weight": _dmk_extract_field(info_div, "Вес, г:"),
        "cover_type": _dmk_extract_field(info_div, "Обложка:"),
        "format": _dmk_extract_field(info_div, "Формат:"),
        "publisher": "ДМК Пресс",
        "language": "ru",
        "isbn": isbn_match.group() if isbn_match else "",
        "original_title": _dmk_extract_field(info_div, "Оригинальное название:"),
    }


def _find_dmk_info_div(soup: BeautifulSoup):
    """Find the first product info div inside quickViewContent."""
    qv = soup.find("div", id="quickViewContent")
    if not qv:
        return None
    span6 = qv.find("div", class_="span6")
    if not span6:
        return None
    span3 = span6.find("div", class_="span3")
    if not span3:
        return None
    info_divs = span3.find_all("div", recursive=False)
    for div in info_divs:
        text = div.get_text()
        if "ISBN:" in text or "Автор:" in text:
            return div
    return None


async def parse_dmk(url: str) -> ParsedBook:
    """Parse a dmkpress.com product page into ParsedBook."""
    soup = await _fetch_page(url)
    title = _parse_dmk_title(soup)
    if not title:
        raise ValueError(f"Could not parse title from {url}")

    info_div = _find_dmk_info_div(soup)
    meta = _parse_dmk_metadata(info_div, soup) if info_div else {}
    price, pdf_price = _parse_dmk_price(soup)
    preview_pdf_url = _parse_dmk_preview_pdf_url(soup)

    return ParsedBook(
        title=title,
        authors=_parse_dmk_authors(info_div) if info_div else "",
        isbn=meta.get("isbn", ""),
        description=_parse_dmk_description(soup),
        price=price,
        compare_at_price=pdf_price,
        cover_image_url=_parse_dmk_cover_url(soup),
        toc_image_urls=[],
        preview_image_urls=[],
        metadata={**meta, "preview_pdf_url": preview_pdf_url},
        source_url=url,
    )


# ── BHV parser ───────────────────────────────────────────────


def _parse_bhv_title(soup: BeautifulSoup) -> str:
    h1 = soup.find("h1")
    return h1.get_text(strip=True) if h1 else ""


def _parse_bhv_authors(soup: BeautifulSoup) -> str:
    spans = soup.find_all("span", class_="author")
    names = []
    for s in spans:
        text = s.get_text(strip=True)
        if text and "no-author" not in " ".join(s.get("class", [])):
            names.append(text)
    return ", ".join(names)


def _parse_bhv_price(soup: BeautifulSoup) -> tuple[int, int | None]:
    """Extract current and old price from WooCommerce markup."""
    p_price = soup.find("p", class_="price")
    if not p_price:
        return 0, None
    ins_tag = p_price.find("ins")
    del_tag = p_price.find("del")
    current = _bhv_extract_amount(ins_tag) if ins_tag else 0
    old = _bhv_extract_amount(del_tag) if del_tag else None
    if not current:
        first = p_price.find("span", class_="woocommerce-Price-amount")
        current = _bhv_extract_amount(first) if first else 0
    return current, old


def _bhv_extract_amount(tag) -> int:
    """Extract price in kopecks from a WooCommerce price tag."""
    if not tag:
        return 0
    text = tag.get_text(strip=True)
    digits = re.sub(r"[^\d]", "", text)
    return int(digits) * 100 if digits else 0


def _parse_bhv_cover_url(soup: BeautifulSoup) -> str:
    og = soup.find("meta", property="og:image")
    if og and og.get("content"):
        return og["content"]
    gallery = soup.find("div", class_="woocommerce-product-gallery")
    if gallery:
        img = gallery.find("img", attrs={"data-large_image": True})
        if img:
            return img["data-large_image"]
    return ""


def _parse_bhv_description(soup: BeautifulSoup) -> str:
    tab = soup.find("div", id="tab-description")
    if tab:
        return tab.get_text(strip=True)
    return ""


def _bhv_get_attr(soup: BeautifulSoup, label: str) -> str:
    """Get attribute from WooCommerce additional info table."""
    tab = soup.find("div", id="tab-additional_information")
    if not tab:
        return ""
    for row in tab.find_all("tr"):
        th = row.find("th")
        td = row.find("td")
        if th and td and label.lower() in th.get_text().lower():
            return td.get_text(strip=True)
    return ""


def _parse_bhv_metadata(soup: BeautifulSoup) -> dict:
    return {
        "isbn": _bhv_get_attr(soup, "ISBN"),
        "pages": _bhv_get_attr(soup, "страниц"),
        "year": _bhv_get_attr(soup, "Год"),
        "cover_type": _bhv_get_attr(soup, "Переплет"),
        "format": _bhv_get_attr(soup, "Габариты"),
        "publisher": "БХВ-Петербург",
        "language": "ru",
        "series": _bhv_get_attr(soup, "Серия"),
    }


def _parse_bhv_preview_url(soup: BeautifulSoup) -> str:
    """Find the PDF preview link (pdfview page)."""
    for a in soup.find_all("a", href=True):
        if "pdfview" in a["href"]:
            href = a["href"]
            if not href.startswith("http"):
                return f"https://bhv.ru{href}"
            return href
    return ""


async def parse_bhv(url: str) -> ParsedBook:
    """Parse a bhv.ru product page into ParsedBook."""
    soup = await _fetch_page(url)
    title = _parse_bhv_title(soup)
    if not title:
        raise ValueError(f"Could not parse title from {url}")

    meta = _parse_bhv_metadata(soup)
    price, old_price = _parse_bhv_price(soup)
    preview_url = _parse_bhv_preview_url(soup)

    return ParsedBook(
        title=title,
        authors=_parse_bhv_authors(soup),
        isbn=meta.get("isbn", ""),
        description=_parse_bhv_description(soup),
        price=price,
        compare_at_price=old_price,
        cover_image_url=_parse_bhv_cover_url(soup),
        toc_image_urls=[],
        preview_image_urls=[],
        metadata={**meta, "preview_pdf_url": preview_url},
        source_url=url,
    )


# ── Eksmo parser ──────────────────────────────────────────────


def _parse_eksmo_title(soup: BeautifulSoup) -> str:
    h1 = soup.find("h1", class_="book-page__card-title")
    if not h1:
        raise ValueError("Title not found")
    return h1.get_text(strip=True)


def _parse_eksmo_authors(soup: BeautifulSoup) -> str:
    div = soup.find("div", class_="book-page__card-author")
    if not div:
        return ""
    links = div.find_all("a", class_="book-page__card-author-link")
    return ", ".join(a.get_text(strip=True) for a in links)


def _eksmo_parse_amount(text: str) -> int:
    """Parse '1 599 ₽' → 159900 (kopecks)."""
    digits = re.sub(r"[^\d]", "", text)
    return int(digits) * 100 if digits else 0


def _parse_eksmo_price(soup: BeautifulSoup) -> tuple[int, int | None]:
    card = soup.find("div", class_="book-page__prices-card")
    if not card:
        return 0, None
    cur = card.find("div", class_="price-insert__price")
    old = card.find("div", class_="price-insert__old-price")
    price = _eksmo_parse_amount(cur.get_text()) if cur else 0
    compare = _eksmo_parse_amount(old.get_text()) if old else None
    return price, compare


def _eksmo_get_prop(soup: BeautifulSoup, label: str) -> str:
    """Extract a property from book-page__card-prop elements."""
    for div in soup.find_all("div", class_="book-page__card-prop"):
        name_span = div.find("span", class_="book-page__card-prop-name")
        if name_span and label.lower() in name_span.get_text().lower():
            # ISBN is inside span.copy__val
            copy_val = div.find("span", class_="copy__val")
            if copy_val:
                return copy_val.get_text(strip=True)
            # Other props: text after the name span
            name_span.extract()
            return div.get_text(strip=True)
    return ""


def _parse_eksmo_cover_url(soup: BeautifulSoup) -> str:
    for img in soup.find_all("img"):
        src = img.get("src", "")
        if "cdn.eksmo.ru" in src and "COVER/cover1" in src:
            return src.replace("w220", "w600")
    return ""


def _parse_eksmo_description(soup: BeautifulSoup) -> str:
    div = soup.find("div", class_="book-page__card-description")
    if not div:
        return ""
    text_el = div.find("div", class_="spoiler__text")
    if text_el:
        return text_el.get_text(separator="\n", strip=True)
    return div.get_text(separator="\n", strip=True)


def _parse_eksmo_metadata(soup: BeautifulSoup) -> dict:
    meta: dict = {}
    mapping = {
        "кол-во страниц": "pages",
        "вес": "weight",
        "формат": "format",
        "обложка": "cover_type",
        "издательство": "publisher",
        "серия": "series",
    }
    for div in soup.find_all("div", class_="book-page__card-prop"):
        name_span = div.find("span", class_="book-page__card-prop-name")
        if not name_span:
            continue
        key = name_span.get_text(strip=True).rstrip(":").lower()
        if key in mapping:
            rest = div.get_text(strip=True).replace(name_span.get_text(), "", 1).strip()
            meta[mapping[key]] = rest
    return meta


async def parse_eksmo(url: str) -> ParsedBook:
    """Parse a book page from eksmo.ru."""
    soup = await _fetch_page(url)
    title = _parse_eksmo_title(soup)
    authors = _parse_eksmo_authors(soup)
    price, compare = _parse_eksmo_price(soup)
    isbn = _eksmo_get_prop(soup, "ISBN")
    cover_url = _parse_eksmo_cover_url(soup)
    description = _parse_eksmo_description(soup)
    metadata = _parse_eksmo_metadata(soup)
    metadata["author"] = authors
    short = description[:497] + "..." if len(description) > 500 else description

    return ParsedBook(
        title=title,
        authors=authors,
        isbn=isbn,
        description=description,
        short_description=short,
        price=price,
        compare_at_price=compare,
        cover_image_url=cover_url,
        toc_image_urls=[],
        preview_image_urls=[],
        metadata=metadata,
        source_url=url,
    )


# ── Alpina Book parser ────────────────────────────────────────


def _parse_alpina_title(soup: BeautifulSoup) -> str:
    h1 = soup.find("h1", class_="b-book-primary__title")
    if not h1:
        raise ValueError("Title not found")
    main = h1.find(class_="b-book-primary__title-main")
    sub = h1.find(class_="b-book-primary__title-sub")
    parts = [main.get_text(strip=True)] if main else []
    if sub:
        parts.append(sub.get_text(strip=True))
    return ". ".join(parts) if parts else h1.get_text(strip=True)


def _parse_alpina_authors(soup: BeautifulSoup) -> str:
    div = soup.find(class_="b-book-primary__authors")
    if not div:
        return ""
    names = [s.get_text(strip=True) for s in div.find_all("span", itemprop="name")]
    return ", ".join(names) if names else div.get_text(strip=True)


def _alpina_parse_amount(text: str) -> int:
    """Parse '1 606 руб.' → 160600 (kopecks)."""
    digits = re.sub(r"[^\d]", "", text)
    return int(digits) * 100 if digits else 0


def _parse_alpina_price(soup: BeautifulSoup) -> tuple[int, int | None]:
    active = soup.find("div", class_=lambda c: c and "b-offer-item" in c and "_active" in c)
    if not active:
        active = soup.find("div", class_="b-offer-item")
    if not active:
        return 0, None
    old_span = active.find("span", class_=lambda c: c and "_old" in c)
    price_spans = active.find_all("span", class_="b-offer-item__price")
    current_span = [s for s in price_spans if "_old" not in (s.get("class") or [])]
    price = _alpina_parse_amount(current_span[0].get_text()) if current_span else 0
    compare = _alpina_parse_amount(old_span.get_text()) if old_span else None
    return price, compare


def _parse_alpina_isbn(soup: BeautifulSoup) -> str:
    return _alpina_get_dt(soup, "ISBN")


def _alpina_get_dt(soup: BeautifulSoup, label: str) -> str:
    for dt in soup.find_all("dt"):
        if label.lower() in dt.get_text(strip=True).lower():
            dd = dt.find_next_sibling("dd")
            if dd:
                return dd.get_text(strip=True)
    return ""


def _parse_alpina_cover_url(soup: BeautifulSoup, base_url: str) -> str:
    img = soup.find("img", itemprop="image")
    if img and img.get("src"):
        src = img["src"]
        if src.startswith("/"):
            from urllib.parse import urljoin
            return urljoin(base_url, src)
        return src
    return ""


def _parse_alpina_description(soup: BeautifulSoup) -> str:
    div = soup.find(class_="i-cut__inner_book-description")
    if not div:
        return ""
    section = div.find("section")
    if section:
        return section.get_text(separator="\n", strip=True)
    return div.get_text(separator="\n", strip=True)


def _parse_alpina_metadata(soup: BeautifulSoup) -> dict:
    meta: dict = {}
    mapping = {
        "количество страниц": "pages",
        "год выпуска": "year",
        "вес": "weight",
        "формат": "format",
        "размер": "dimensions",
        "издательство": "publisher",
        "тип издания": "cover_type",
        "оригинальное название": "original_title",
    }
    for dt in soup.find_all("dt"):
        key = dt.get_text(strip=True).lower()
        dd = dt.find_next_sibling("dd")
        if dd and key in mapping:
            meta[mapping[key]] = dd.get_text(strip=True)
    return meta


async def parse_alpina(url: str) -> ParsedBook:
    """Parse a book page from alpinabook.ru."""
    soup = await _fetch_page(url)
    title = _parse_alpina_title(soup)
    authors = _parse_alpina_authors(soup)
    price, compare = _parse_alpina_price(soup)
    isbn = _parse_alpina_isbn(soup)
    cover_url = _parse_alpina_cover_url(soup, url)
    description = _parse_alpina_description(soup)
    metadata = _parse_alpina_metadata(soup)
    metadata["author"] = authors
    short = description[:497] + "..." if len(description) > 500 else description

    return ParsedBook(
        title=title,
        authors=authors,
        isbn=isbn,
        description=description,
        short_description=short,
        price=price,
        compare_at_price=compare,
        cover_image_url=cover_url,
        toc_image_urls=[],
        preview_image_urls=[],
        metadata=metadata,
        source_url=url,
    )


# ── Utilities ────────────────────────────────────────────────


def _transliterate(text: str) -> str:
    result = []
    for ch in text.lower():
        result.append(_TRANSLIT_MAP.get(ch, ch))
    return "".join(result)


def generate_slug(title: str) -> str:
    """Generate URL slug from a Russian title."""
    slug = _transliterate(title)
    slug = re.sub(r"[^a-z0-9\s-]", "", slug)
    slug = re.sub(r"[\s]+", "-", slug.strip())
    return re.sub(r"-{2,}", "-", slug)[:300]


def generate_sku(isbn: str, prefix: str = "PITER") -> str:
    clean = isbn.replace("-", "")
    return f"{prefix}-{clean}" if clean else f"{prefix}-{uuid.uuid4().hex[:8]}"


def _images_to_pdf(images: list[bytes]) -> bytes:
    """Convert a list of image bytes into a single PDF."""
    pdf = FPDF(unit="pt")
    for img_bytes in images:
        pil_img = Image.open(io.BytesIO(img_bytes))
        w, h = pil_img.size
        pdf.add_page(format=(w, h))
        pdf.image(io.BytesIO(img_bytes), x=0, y=0, w=w, h=h)
    buf = io.BytesIO()
    pdf.output(buf)
    return buf.getvalue()


# ── S3 upload ────────────────────────────────────────────────


def _upload_to_s3(key: str, data: bytes, content_type: str) -> str:
    """Upload data to S3 and return the public URL."""
    from app.services.s3_service import _get_client
    client = _get_client()
    client.put_object(
        Bucket=settings.s3_bucket, Key=key,
        Body=data, ContentType=content_type,
    )
    if settings.s3_public_url:
        return f"{settings.s3_public_url}/{key}"
    return key


# ── Product creation ─────────────────────────────────────────


async def _upload_cover(product_id: str, parsed: ParsedBook) -> tuple[str, str]:
    """Download cover image and upload to S3."""
    if not parsed.cover_image_url:
        return "", ""
    images = await _download_images_batch([parsed.cover_image_url])
    if not images:
        return "", ""
    s3_key = f"shop-products/{product_id}/cover.jpg"
    url = _upload_to_s3(s3_key, images[0], "image/jpeg")
    return s3_key, url


async def _download_direct_pdf(url: str) -> bytes | None:
    """Download a PDF file directly from a URL."""
    async with httpx.AsyncClient(
        timeout=60, follow_redirects=True,
        headers={"User-Agent": _USER_AGENT},
    ) as client:
        try:
            resp = await client.get(url)
            resp.raise_for_status()
            return resp.content
        except httpx.HTTPError:
            logger.warning("Failed to download PDF: %s", url)
            return None


async def _upload_preview_pdf(
    product_id: str, parsed: ParsedBook,
) -> str:
    """Download TOC + preview images/PDF, upload to S3."""
    direct_pdf_url = parsed.metadata.get("preview_pdf_url", "")
    if direct_pdf_url:
        pdf_bytes = await _download_direct_pdf(direct_pdf_url)
        if pdf_bytes:
            s3_key = f"shop-previews/{product_id}/preview.pdf"
            _upload_to_s3(s3_key, pdf_bytes, "application/pdf")
            return s3_key

    all_urls = parsed.toc_image_urls + parsed.preview_image_urls
    if not all_urls:
        return ""
    images = await _download_images_batch(all_urls)
    if not images:
        return ""
    pdf_bytes = _images_to_pdf(images)
    s3_key = f"shop-previews/{product_id}/preview.pdf"
    _upload_to_s3(s3_key, pdf_bytes, "application/pdf")
    return s3_key


async def _check_duplicate(isbn: str, db: AsyncSession) -> bool:
    """Check if a product with this ISBN already exists."""
    if not isbn:
        return False
    row = await db.execute(
        select(ShopProduct).where(
            ShopProduct.metadata_json["isbn"].as_string() == isbn
        )
    )
    return row.scalar_one_or_none() is not None


def _build_metadata_json(parsed: ParsedBook) -> dict:
    meta = {
        "author": parsed.authors,
        "isbn": parsed.isbn,
        "publisher": parsed.metadata.get("publisher", ""),
        "pages": parsed.metadata.get("pages", ""),
        "year": parsed.metadata.get("year", ""),
        "language": parsed.metadata.get("language", "ru"),
    }
    for key in ("weight", "cover_type", "format", "theme"):
        if parsed.metadata.get(key):
            meta[key] = parsed.metadata[key]
    meta["source_url"] = parsed.source_url
    return meta


async def create_product_from_parsed(
    parsed: ParsedBook, category_id: str, db: AsyncSession,
) -> dict:
    """Create ShopProduct from parsed data, upload files to S3."""
    if await _check_duplicate(parsed.isbn, db):
        raise ValueError(f"Product with ISBN {parsed.isbn} already exists")

    product_id = str(uuid.uuid4())
    short_desc = parsed.description[:500] if parsed.description else ""

    product = ShopProduct(
        id=product_id,
        category_id=category_id,
        sku=generate_sku(parsed.isbn, _get_sku_prefix(parsed.source_url)),
        title=parsed.title,
        slug=generate_slug(parsed.title),
        description=parsed.description,
        short_description=short_desc,
        product_type="physical",
        price=parsed.price,
        compare_at_price=parsed.compare_at_price,
        currency="RUB",
        is_active=True,
        metadata_json=_build_metadata_json(parsed),
        tags=["книга", parsed.metadata.get("publisher", "").lower()],
    )
    db.add(product)
    await db.flush()

    s3_key, cover_url = await _upload_cover(product_id, parsed)
    if cover_url:
        img = ShopProductImage(
            product_id=product_id, s3_key=s3_key,
            url=cover_url, alt_text=parsed.title, is_primary=True,
        )
        db.add(img)

    preview_key = await _upload_preview_pdf(product_id, parsed)
    if preview_key:
        product.preview_file_s3_key = preview_key

    await db.commit()
    return {
        "id": product_id, "title": parsed.title,
        "isbn": parsed.isbn, "price": parsed.price,
    }


# ── Router: domain → parser ─────────────────────────────────


def _url_host(url: str) -> str:
    from urllib.parse import urlparse
    host = (urlparse(url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


_HOST_SKU = {
    "dmkpress.com": "DMK",
    "bhv.ru": "BHV",
    "alpinabook.ru": "ALP",
    "eksmo.ru": "EKSMO",
    "piter.com": "PITER",
}


def _get_sku_prefix(url: str) -> str:
    """Return SKU prefix based on publisher domain."""
    return _HOST_SKU.get(_url_host(url), "PITER")


def get_parser_for_url(url: str):
    """Return the parser function for a given URL."""
    host = _url_host(url)
    mapping = {
        "piter.com": parse_piter,
        "dmkpress.com": parse_dmk,
        "bhv.ru": parse_bhv,
        "alpinabook.ru": parse_alpina,
        "eksmo.ru": parse_eksmo,
    }
    if host not in mapping:
        raise ValueError(f"Unsupported publisher URL: {url}")
    return mapping[host]
