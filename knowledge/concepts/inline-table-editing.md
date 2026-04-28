---
title: "Inline Table Editing for Products"
aliases: [table-view-editing, inline-price-editing, product-table-view]
tags: [frontend, ux, shop, admin]
sources:
  - "daily/2026-04-14.md"
created: 2026-04-14
updated: 2026-04-14
---

# Inline Table Editing for Products

The Trajectory admin "Управление товарами" (product management) section includes a table view with inline editing, allowing administrators to quickly modify product prices, old prices, and stock quantities directly in the table without opening a separate edit form. Changes are saved via PATCH on Enter or blur, and canceled on Escape.

## Key Points

- Table view provides a compact overview of all products with editable cells for price, old price, and stock
- Clicking a cell activates an input field; Enter or blur triggers a PATCH request to save the value
- Escape cancels the edit and restores the previous value
- Prices are entered in rubles (user-facing) but converted to kopecks (integer) before saving to the backend
- Focus on the input is handled via callback ref rather than `autoFocus` to avoid react-doctor warnings

## Details

The inline editing pattern was chosen over a modal or form-based approach because administrators frequently need to update prices across many products in a single session — for example, when a publisher changes wholesale pricing. A modal would require open/close/save cycles for each product, while inline editing allows rapid tabbing through rows with minimal interaction overhead.

The implementation uses a click handler on table cells to toggle between display mode (showing the formatted value) and edit mode (rendering an `<input>` element). The input receives focus via a callback ref (`ref={el => el?.focus()}`) rather than React's `autoFocus` prop, because react-doctor flags `autoFocus` as a lint warning. On blur or Enter keypress, the component dispatches a PATCH request to the product API endpoint with the updated field value. On Escape keypress, the component reverts to display mode without saving. The price conversion from rubles to kopecks (multiplying by 100) happens at the save boundary, ensuring the input always shows human-readable ruble values while the API receives the integer kopeck representation the backend expects.

This table view complements the existing card/grid view of products. The card view is better for visual browsing (showing cover images and full descriptions), while the table view is optimized for batch data entry and quick price comparisons across the catalog.

## Related Concepts

- [[concepts/shop-parser-architecture]] - The parser populates the product catalog that the table view manages
- [[concepts/react-doctor-lint-patterns]] - autoFocus warning led to the callback ref pattern for input focus

## Sources

- [[daily/2026-04-14.md]] - Session (13:20): Added table view with inline editing for price, old price, and stock; prices entered in rubles, saved in kopecks; callback ref instead of autoFocus
