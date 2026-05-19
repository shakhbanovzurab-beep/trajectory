"""Smoke tests for the pure parsing layer."""

from __future__ import annotations

from scraper.parsing import (
    Extractor,
    extract_article_slugs,
    guess_doi,
    guess_udc,
    has_next_page,
    parse_authors_var,
)

_ARTICLE_HTML = """
<html><head>
<meta name="citation_title" content="Тестовая статья по строительству"/>
<meta name="citation_author" content="Иванов И. И."/>
<meta name="citation_author" content="Петров П. П."/>
<meta name="citation_keywords" content="бетон, балка, прочность"/>
<meta name="citation_journal_title" content="Вестник строительства"/>
<meta name="citation_publication_date" content="2024/12"/>
<meta name="citation_issn" content="1234-5678"/>
<meta name="citation_pdf_url" content="https://cyberleninka.ru/article/n/test/pdf"/>
<meta name="eprints.abstract" content="Аннотация про прочность бетона."/>
</head><body>
<span itemscope itemtype="http://schema.org/ScholarlyArticle">
  <i itemprop="headline">MD title</i>
  <time itemprop="datePublished" datetime="2024">2024</time>
  <span itemprop="articleSection">Строительство и архитектура</span>
  <p itemprop="description">MD abstract</p>
</span>
<script>var authors = app.element(x, y, {"authors":[{"id":1,"name":"Иванов И. И.","link":"","status":""}]});</script>
<div itemprop="articleBody">
УДК 624.012.45 Текст. doi: 10.1234/example.2024 ...
Список литературы 1. Иванов И. И. Что-то. М., 2020. 100 с. 2. Петров П. П. Иное. СПб., 2019. 50 с.
</div>
<a href="/article/n/foo-bar">x</a>
<a href="/article/n/foo-bar/pdf">y</a>
<a href="/article/n/baz">z</a>
<a href="/article/c/civil-engineering/2">next</a>
<div class="label vak">ВАК</div>
</body></html>
"""

_NON_VAK_HTML = _ARTICLE_HTML.replace('<div class="label vak">ВАК</div>', '')


def test_extract_metadata_combines_sources() -> None:
    meta = Extractor.extract_metadata(
        _ARTICLE_HTML,
        slug="test",
        article_url="https://cyberleninka.ru/article/n/test",
        category="civil-engineering",
    )
    assert meta.title == "Тестовая статья по строительству"
    assert [a.name for a in meta.authors] == ["Иванов И. И."]
    assert meta.keywords == ["бетон", "балка", "прочность"]
    assert meta.year == 2024
    assert meta.journal == "Вестник строительства"
    assert meta.udc == "624.012.45"
    assert meta.doi == "10.1234/example.2024"
    assert meta.pdf_url == "https://cyberleninka.ru/article/n/test/pdf"
    assert meta.abstract == "MD abstract"


def test_extract_fulltext_finds_references() -> None:
    body, references = Extractor.extract_fulltext(_ARTICLE_HTML)
    assert "УДК" in body
    assert {r.order for r in references} == {1, 2}


def test_article_links_and_pagination() -> None:
    slugs = extract_article_slugs(_ARTICLE_HTML)
    assert slugs == ["foo-bar", "baz"]
    assert has_next_page(_ARTICLE_HTML, current_page=1)
    assert not has_next_page(_ARTICLE_HTML, current_page=5)


def test_heuristics_return_none_when_absent() -> None:
    assert guess_doi("no doi here") is None
    assert guess_udc("no udc marker") is None


def test_authors_js_parses_array() -> None:
    refs = parse_authors_var(_ARTICLE_HTML)
    assert len(refs) == 1
    assert refs[0].name == "Иванов И. И."


def test_vak_marker_detected() -> None:
    meta = Extractor.extract_metadata(
        _ARTICLE_HTML, slug="x", article_url="https://example.test/article/n/x", category="c",
    )
    assert meta.is_vak is True


def test_vak_marker_absent() -> None:
    meta = Extractor.extract_metadata(
        _NON_VAK_HTML, slug="x", article_url="https://example.test/article/n/x", category="c",
    )
    assert meta.is_vak is False
