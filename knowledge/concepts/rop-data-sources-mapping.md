---
title: "РОП Data Sources Mapping — Categories A/B/C and Cross-Analytics K1–K10"
aliases: [rop-data-sources, source-catalog-rop, kategoria-a-b-v, k1-k10, cross-analytics-rop]
tags: [project, rop, data-architecture, edtech, integration, catalog, x-trajectory]
sources:
  - "daily/2026-06-19.md"
created: 2026-06-19
updated: 2026-06-19
---

# РОП Data Sources Mapping — Categories A/B/C and Cross-Analytics K1–K10

The data-sources mapping is the structural backbone of the [[concepts/rop-program-director-document]]. It catalogs every signal the X-Trajectory platform can consume, produce, or query on behalf of a Head of Educational Program (РОП), grouped into three categories by ownership and integration cost: **A** (platform-internal — already available), **Б** (university-internal — unlocked by integration sprints), **В** (external — government registries and industry sources). The catalog is paired with ten cross-analytics combinations (**K1–K10**) that each link a specific subset of sources to a specific РОП decision, so the data isn't just inventoried — it's tied to actions.

## Key Points

- **Category A — Platform-internal (16+ sources)**: student profiles, vacancy postings, matching scores, applications, reviews, employment outcomes, retention events, mentor feedback; includes the load-bearing А9 `hired` event, the А16 РОП cabinet itself, and the messaging / handshake records that surface engagement signal
- **Category Б — University-internal (1С, LMS, ОПОП, finances)**: integration with university student-information systems (1С: Университет), Moodle / institutional LMS, the ОПОП (Основная профессиональная образовательная программа) curriculum specifications, and finance for tuition / scholarship correlation
- **Category В — External (8+ sources)**: ГИВЦ Минобрнауки (Ministry stats portal), СФР (Social Fund) trudoustrojstvo monitoring, ФИС ФРДО (federal diploma registry), LiftUp (Приоритет-2030 dashboard), HH API, профстандарты (national professional standards), НРС (национальный реестр специалистов в строительстве — National Register of Construction Specialists), live ГОСТ/СП corpus, DaData
- **K1–K10 cross-analytics**: ten paired-source insights, e.g., курикулум-разрыв (ОПОП vs. live vacancy demand), salary-tier matching (profile expectations vs. market offers), retention × employment correlation, мониторинг компетентностного дрейфа (which competencies in ОПОП no longer appear in vacancies)
- Construction-vertical sources (В6 профстандарты, В7 НРС, В8 ГОСТ/СП live corpus) are the catalog's strategic differentiator and are detailed in [[concepts/trajectory-construction-vertical-data-differentiators]]

## Details

The three-category split is deliberately ordered by integration friction, not by importance. Category A is what the platform already collects — no negotiation with the university, no API contracts to sign, no government portal credentials to obtain. This means the catalog can demonstrate immediate value to a pilot university using only A-sources, and the larger sprint roadmap (Sprint 1 РОП cabinet → Sprint 5 resources) is a story of progressively widening the data aperture rather than a story of "wait for everything." Category Б is the integration sprint phase where the platform connects to the university's own systems — 1С: Университет is the canonical SIS for Russian universities and exposes student rosters, course registrations, GPA, and stipend status; Moodle (or whichever LMS the university actually runs — the РОП document explicitly notes ДГТУ's stack must be verified) exposes learning-engagement signals; ОПОП is the official competency / discipline catalog that the curriculum-gap analyses (K1, K2) operate against. Category В is the federal and industry sources whose value is leveraged but whose access pattern varies — some are open APIs, some require manual scraping, some require an MoU.

The K1–K10 cross-analytics are what turn the catalog from "data warehouse design" into "product spec." Each Kn combination names: which sources it consumes, what insight it produces, and what specific РОП decision the insight informs. K-combinations include the curriculum-gap analyses (which competencies are in ОПОП but not in vacancies, and vice versa), retention-vs-employment outcome correlation (do students who stayed engaged longer with platform mentors get hired faster?), salary-expectation alignment (do profile-stated expectations match market-offered salaries by direction?), and the trudoustrojstvo funnel decomposition (where do students drop off between matched → applied → interviewed → hired). The naming convention K1–K10 mirrors the F1–F5 / Sprint 1–5 structure of the rest of the document so cross-references stay clean.

A persistent technical risk in the A-category sources is the discipline of the `hired` event (А9): if it is recorded as a free-form admin action rather than a programmatic consequence of an InternshipAgreement transitioning to a closed state, the trudoustrojstvo KPI under-measures because not every hire produces a `hired` event. This is the catalog's single most load-bearing instrumentation point and is covered separately in [[concepts/hired-event-employment-reporting-risk]].

The catalog explicitly notes which sources feed which destinations in [[concepts/minobrnauki-reporting-data-flow]] — e.g., A9 + В5 СФР → trudoustrojstvo monitoring, A-sources + Б-finances → Приоритет-2030 dashboard, Б-ОПОП + В6 профстандарты → ВПО-1 curriculum reporting. This bidirectional mapping (source → analytic + source → report) is what lets the РОП document make defensible claims about reporting impact rather than vague "we have data" claims.

## Related Concepts

- [[concepts/rop-program-director-document]] — The parent document this mapping is the backbone of
- [[concepts/minobrnauki-reporting-data-flow]] — How the catalog's sources feed Мониторинг эффективности, ВПО-1, Приоритет-2030
- [[concepts/trajectory-construction-vertical-data-differentiators]] — The construction-specialization subset of category В (профстандарты, НРС, ГОСТ/СП)
- [[concepts/hired-event-employment-reporting-risk]] — The instrumentation discipline that the load-bearing А9 source requires
- [[concepts/trajectory-construction-channels-migration]] — The construction-vertical positioning that the В-category differentiators reinforce at the data layer

## Sources

- [[daily/2026-06-19.md]] — Session (20:59): Catalog produced in `rop/РОП_источники_данных_X-Trajectory.md` with sources mapped in three categories (A platform-internal, Б university-internal, В external); ten K1–K10 cross-analytics combinations defined, each linking specific sources to a РОП decision; priority investment areas identified as the А16 РОП cabinet plus Б 1С/LMS/ОПОП integrations plus the В6/В7/В8 construction-vertical sources; the А9 `hired` event flagged as the catalog's single weakest instrumentation point
