---
title: "Shop Parser Architecture"
aliases: [book-parser, shop-parser-service, site-specific-parser]
tags: [backend, parsing, scraping, shop, architecture, sse]
sources:
  - "daily/2026-04-14.md"
created: 2026-04-14
updated: 2026-04-14
---

# Shop Parser Architecture

The Trajectory shop module includes a web scraping service (`shop_parser_service.py`) that extracts product metadata from external bookstore websites. Each supported site has a site-specific parser that maps the site's HTML structure to a common product schema. As of 2026-04-14, five publishers are supported: Питер (piter.com), ДМК Пресс (dmkpress.com), БХВ (bhv.ru, in progress), Альпина (alpinabook.ru), and Эксмо (eksmo.ru). The parser uses SSE streaming for real-time progress feedback.

## Key Points

- The parser service lives in `backend/app/services/shop_parser_service.py` with a frontend admin UI at `frontend/src/pages/admin/AdminShopParser.tsx`
- Each site requires a custom parser because HTML structures differ: dmkpress.com has its own layout, bhv.ru uses WooCommerce conventions, alpinabook.ru and eksmo.ru have unique structures
- Product fields extracted: title, author, price, ISBN, description, preview PDF URL, cover image; each parser generates SKU with a site-specific prefix (e.g., `ALP`, `EKSMO`)
- The `ParseRequest` Pydantic model accepts a list of URLs (`max_length=500`, raised from 20) for batch processing
- Parser refactored to SSE (Server-Sent Events) — results stream per-URL with a frontend progress bar
- Backend request logging was added to aid debugging of parse failures

## Details

The parser architecture follows a strategy pattern: a common interface accepts a URL, identifies the target site by domain, and dispatches to the appropriate site-specific parser function. Each parser uses BeautifulSoup (or similar) to extract product data from the HTML, mapping site-specific selectors to the common product schema defined in `backend/app/schemas/shop.py`.

The bhv.ru parser targets a WooCommerce storefront with the following selector mapping: product title from `<h1>`, author from `span.author`, price from `p.price` (handling WooCommerce's `del`/`ins` pattern for sale prices), ISBN and other attributes from `#tab-additional_information`, product description from `#tab-description`, and preview PDF via links matching the `pdfview?to=view_...pdf` URL pattern. The dmkpress.com parser was completed in a prior session and is fully operational.

The alpinabook.ru parser extracts: title from `h1.b-book-primary__title`, author from `span[itemprop="name"]`, price from `div.b-offer-item._active`, ISBN and metadata from `<dt>/<dd>` pairs, with SKU prefix `ALP`. The eksmo.ru parser extracts: title from `h1.book-page__card-title`, authors from `a.book-page__card-author-link`, price from `div.price-insert__price` (taking the first `div.prices-card` block for the physical book price, not the e-book price), and cover images at w600 resolution (upgraded from the default w220). SKU prefix is `EKSMO`.

The admin UI (`AdminShopParser.tsx`) allows administrators to paste a list of URLs and trigger parsing. The parser was refactored from batch HTTP response to SSE streaming — results are delivered per-URL with a progress bar and counter on the frontend. The frontend state uses `useReducer` to handle streaming updates while maintaining react-doctor 100/100 compliance. For implementation details on the SSE architecture, see [[concepts/sse-streaming-parser]]. Additionally, a table view with inline editing was added to the product management section — see [[concepts/inline-table-editing]].

## Related Concepts

- [[concepts/pydantic-422-error-handling]] - Validation errors from the ParseRequest model caused 422 responses that the frontend couldn't display properly
- [[concepts/bulk-operation-scalability]] - Large URL batches exposed timeout and feedback issues, resolved by SSE
- [[concepts/sse-streaming-parser]] - The SSE streaming architecture used for real-time progress feedback
- [[concepts/inline-table-editing]] - Table view for managing parsed products with inline price editing

## Sources

- [[daily/2026-04-14.md]] - Session (10:41): Added dmkpress.com parser, began bhv.ru WooCommerce parser, raised URL limit from 20 to 500, added backend request logging
- [[daily/2026-04-14.md]] - Session (13:20): Added alpinabook.ru and eksmo.ru parsers, refactored to SSE streaming, added table view with inline editing
