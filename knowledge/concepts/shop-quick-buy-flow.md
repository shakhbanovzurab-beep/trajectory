---
title: "Shop Quick-Buy Flow Refactoring"
aliases: [quick-buy-flow, pvz-inline-order, quickbuymodal-removal]
tags: [shop, frontend, ux, architecture, refactoring]
sources:
  - "daily/2026-04-16.md"
created: 2026-04-16
updated: 2026-04-16
---

# Shop Quick-Buy Flow Refactoring

The Trajectory shop quick-buy flow was refactored on 2026-04-16 to eliminate the `QuickBuyModal` component. PVZ (pickup point) selection and recipient information entry were moved from a standalone modal onto the `ShopOrderDetail.tsx` page, shown inline only for orders with `payment_status === 'pending'`. This aligns delivery info collection with the order lifecycle rather than the product page.

## Key Points

- `QuickBuyModal` was removed from `ShopProduct.tsx` — quick-buy now creates an order and redirects to the order detail page
- PVZ map picker (`PvzMapPicker`) and recipient name input render inline on `ShopOrderDetail.tsx` only when `payment_status === 'pending'`
- The "Pay" button first PATCHes delivery info (notes, shipping address) via a new backend endpoint, then proceeds to payment
- Recipient name is auto-filled from `user.name` in both `ShopOrderDetail` and `ShopCheckout`, reducing friction
- A new PATCH endpoint was added to the backend (`shop_orders.py`) because no endpoint existed for updating order delivery info post-creation

## Details

The original quick-buy flow presented a modal on the product page (`ShopProduct.tsx`) where users selected a pickup point and entered recipient details before creating an order. This was architecturally awkward: the modal duplicated form logic that already existed (or should exist) on the order detail page, and it coupled delivery information collection to the product browsing context rather than the order management context.

The refactored flow separates concerns cleanly. The product page's "quick buy" button creates an order with minimal information and redirects the user to `ShopOrderDetail.tsx`. There, pending orders display an inline form section with the `PvzMapPicker` component for selecting a CDEK pickup point and a text input for recipient name. The "Pay" button triggers a two-step process: first, a PATCH request saves the delivery info (shipping address from PVZ selection, recipient notes) to the order, then the payment flow initiates. This ensures delivery info is persisted before payment, preventing data loss if payment is interrupted.

The backend required a new PATCH endpoint in `shop_orders.py` to support updating an existing order's delivery information. Previously, order creation was the only point where delivery info could be set — there was no mechanism to update it after the fact. The new endpoint accepts `notes` and `shipping_address` fields for orders in the `pending` payment status, rejecting updates to orders that have already been paid.

The `useReducer` refactor was triggered by react-doctor's 5+ `useState` warning on `ShopOrderDetail.tsx` after adding the PVZ and recipient state variables. See [[concepts/usereducer-migration-pitfalls]] for the specific issues encountered during this refactoring.

## Related Concepts

- [[concepts/usereducer-migration-pitfalls]] - The useReducer refactoring triggered by adding PVZ/recipient state to ShopOrderDetail
- [[concepts/react-doctor-lint-patterns]] - 5+ useState warning that drove the useReducer migration
- [[concepts/inline-table-editing]] - Another instance of replacing modal-based editing with inline UI in the shop module

## Sources

- [[daily/2026-04-16.md]] - Session (16:37): QuickBuyModal removed, PVZ + recipient moved inline to ShopOrderDetail for pending orders, new PATCH endpoint added for delivery info, recipient auto-filled from user.name
