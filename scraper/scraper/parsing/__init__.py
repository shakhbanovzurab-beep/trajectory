"""Pure HTML→data parsers. Leaf module — no I/O imports."""

from scraper.parsing.article_links import extract_article_slugs, has_next_page
from scraper.parsing.authors_js import parse_authors_var
from scraper.parsing.extractor import Extractor
from scraper.parsing.fulltext_extract import extract_body_text, extract_references
from scraper.parsing.heuristics import guess_doi, guess_udc
from scraper.parsing.meta_tags import parse_citation_meta, parse_eprints, parse_opengraph
from scraper.parsing.microdata import parse_scholarly_article

__all__ = [
    "Extractor",
    "extract_article_slugs",
    "extract_body_text",
    "extract_references",
    "guess_doi",
    "guess_udc",
    "has_next_page",
    "parse_authors_var",
    "parse_citation_meta",
    "parse_eprints",
    "parse_opengraph",
    "parse_scholarly_article",
]
