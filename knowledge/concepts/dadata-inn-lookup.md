---
title: "DaData INN Lookup for Employer Autofill"
aliases: [dadata-api, inn-autofill, company-registry-lookup, inn-company-lookup]
tags: [backend, frontend, employer, onboarding, api, integration]
sources:
  - "daily/2026-05-01.md"
created: 2026-05-01
updated: 2026-05-01
---

# DaData INN Lookup for Employer Autofill

The Trajectory employer onboarding integrates DaData's company registry API to auto-populate company details when an employer enters their INN (ИНН — Russian taxpayer ID number). The lookup triggers automatically on INN input without requiring a separate search button, providing immediate feedback as the employer types their 10-digit organization INN.

## Key Points

- DaData API was chosen over FNS (Federal Tax Service) because FNS endpoints were unreachable from the Trajectory server
- Free DaData API key stored in `.env` — no paid subscription required for basic company lookup
- Autofill triggers automatically on INN input (no search button) — the "loupe" button was explicitly removed per product decision
- Data populated from DaData: company name, legal address, and other official registry fields
- Part of the employer onboarding flow, which routes employers with `onboarding === null` to `/onboarding` after login

## Details

Russian businesses are identified by their INN (Individual Taxpayer Number — ИНН): 10 digits for organizations, 12 digits for individual entrepreneurs. The Trajectory platform needs to verify employer identity and pre-populate their company profile with official registry data during onboarding. Three approaches were evaluated: (1) FNS (Federal Tax Service) direct API, (2) DaData API, (3) EGRUL web scraping.

The FNS API was the first choice as the official source, but it was unreachable from the Trajectory server during implementation — likely a geo-restriction or service access requirement. DaData was selected as the alternative because it provides a free tier sufficient for the onboarding use case, has a well-documented REST API, and aggregates data from official registries (FNS, EGRUL). The free API key was added directly to `.env`.

The original implementation included a "loupe" (search) button that the user would click after entering the INN to trigger the lookup. This was replaced with automatic triggering on INN input — the lookup fires when the INN field reaches a valid length without requiring additional user action. This reduces friction in the onboarding flow: entering the INN is sufficient to populate company form fields, which the employer can then review and edit before proceeding.

This is a simpler integration pattern compared to the OAuth-based integrations framework (see [[concepts/integrations-foundation]]): DaData uses a plain API key in the request header, not OAuth token exchange, so there is no token refresh, revocation, or user-facing authorization step. The integration lives in the employer onboarding step that collects company information.

## Related Concepts

- [[concepts/trajectory-onboarding-flow]] — The onboarding flow where INN lookup is triggered
- [[concepts/integrations-foundation]] — OAuth-based external service integrations; DaData follows a simpler (API key) pattern by contrast
- [[concepts/deployment-env-propagation]] — API keys like DaData must be in `.env` and propagated to Docker containers
- [[concepts/auth-loading-state-pattern]] — The flash fix applied in the same session that introduced DaData

## Sources

- [[daily/2026-05-01.md]] — Session (08:59): DaData API integrated for INN lookup; FNS unreachable from server; free key added to `.env`; search button removed in favor of automatic triggering on INN input
