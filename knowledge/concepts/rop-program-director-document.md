---
title: "РОП 3.0 Data-Sources / Reporting / Benefits Document"
aliases: [rop-document, rop-3.0, head-of-educational-program, rop-paspport, rop-istochniki-dannyh]
tags: [project, rop, edtech, construction, university, documentation, x-trajectory]
sources:
  - "daily/2026-06-19.md"
created: 2026-06-19
updated: 2026-06-19
---

# РОП 3.0 Data-Sources / Reporting / Benefits Document

The РОП 3.0 (Руководитель образовательной программы — Head of Educational Program) document is a structured project artifact built for the X-Trajectory platform that maps every data source the platform can ingest or produce, how those data flow into the РОП's day-to-day work, and how that work in turn affects the university's Ministry of Education reporting and federal-program rankings. The document was authored over two sessions on 2026-06-19 and committed to `rop/РОП_источники_данных_X-Trajectory.md`. Its purpose is to give a РОП (and the university's vice-rector for education) a single reference that answers "what does X-Trajectory know that I don't, and what reporting can it close for me?"

## Key Points

- Three source categories: **А** (platform-internal data — student profiles, vacancies, matching, reviews, outcomes), **Б** (university-internal data — 1С, LMS, ОПОП, finances), **В** (external — ГИВЦ Минобрнауки, СФР trudoustrojstvo monitoring, ФИС ФРДО, LiftUp, HH API, профстандарты/НРС, ГОСТ/СП, DaData)
- Ten cross-analytics combinations (K1–K10) link sources to insights and concrete РОП decisions (e.g., курикулум-разрыв between ОПОП and live vacancy demand, salary-tier matching, retention vs. employment outcome correlation)
- Maps how platform data flows into three federal reporting destinations: **Мониторинг эффективности вузов**, **ВПО-1**, and **Приоритет-2030**
- Sprint roadmap orders investments: Sprint 1 РОП cabinet → Sprint 2 internal integrations (1С/LMS/ОПОП) → Sprint 3 external reporting (ГИВЦ/СФР/LiftUp) → Sprint 4 industry enrichment (профстандарты, НРС, ГОСТ) → Sprint 5 resources
- Source documents in `rop/` (паспорт `.docx`, presentation `.pptx`, research `.docx`) were extracted via raw ZIP+XML parsing because `python-docx`/`python-pptx`/`pandoc` were not available on the dev host (see [[concepts/office-docx-pptx-zip-xml-extraction]])

## Details

The document's central thesis is that the РОП is a high-leverage role that is structurally under-supported in Russian universities — they own the program's outcomes but lack the data infrastructure to manage those outcomes the way modern product owners manage products. X-Trajectory's value to a university is therefore not "another LMS" but a **horizontal data layer** that gives the РОП a real-time view of the employment funnel (profile completeness → vacancy matching → applications → offers → trudoustrojstvo → 6-month-retention) plus the curricular signal (which competencies in ОПОП actually match the vacancy market, which don't, which are missing). The 8.1–8.4 benefits tables quantify this as operational savings, financial uplift (через Приоритет-2030 grants and trudoustrojstvo KPI movement), reputational gains, and HR-of-the-program improvements.

The data-source mapping (see [[concepts/rop-data-sources-mapping]] for the full catalog) is the document's structural backbone because it makes the platform's coverage concrete. Source category A is what the platform already has; category Б is what integration sprints unlock; category В is what differentiates the platform in the construction-specialization niche from generic career services that have none of the industry registries indexed (see [[concepts/trajectory-construction-vertical-data-differentiators]]). The Ministry reporting impact section (see [[concepts/minobrnauki-reporting-data-flow]]) translates the data into the indicators a vice-rector cares about: trudoustrojstvo ≥70 % becomes a measurable, defensible number rather than a survey artifact.

A specific technical risk surfaced during authoring: the `hired` event in platform data (А9) is the load-bearing event for the trudoustrojstvo KPI, and if it is not disciplined (tied to a real lifecycle transition like InternshipAgreement closure rather than a free-form admin click), the whole reporting story under-measures. This risk is flagged in [[concepts/hired-event-employment-reporting-risk]].

The two-session authoring path itself produced a generalizable lesson: the IDE editor can show drafted content that does not yet exist as a file on disk, so the first compile-time question must be "does this file exist?" rather than "what does it say?" — see [[concepts/ide-unsaved-draft-disk-mismatch]].

## Related Concepts

- [[concepts/rop-data-sources-mapping]] — The detailed A/B/C source catalog and K1–K10 cross-analytics that this document carries
- [[concepts/minobrnauki-reporting-data-flow]] — How platform data feeds Мониторинг эффективности, ВПО-1, Приоритет-2030 — the value-prop story for the vice-rector
- [[concepts/trajectory-construction-vertical-data-differentiators]] — Профстандарты / НРС / ГОСТ-СП sources that distinguish X-Trajectory in the construction-engineering niche
- [[concepts/hired-event-employment-reporting-risk]] — The single weakest link in the trudoustrojstvo KPI measurement chain
- [[concepts/office-docx-pptx-zip-xml-extraction]] — Source-document extraction technique used when `python-docx`/`pptx`/`pandoc` were unavailable
- [[concepts/ide-unsaved-draft-disk-mismatch]] — Authoring lesson surfaced during this work
- [[concepts/trajectory-construction-channels-migration]] — Same construction-vertical positioning shift; the РОП document is the institutional-stakeholder face of that positioning

## Sources

- [[daily/2026-06-19.md]] — Session (17:53): Initial work started — source `.docx` and `.pptx` files in `rop/` had to be parsed via raw ZIP+XML extraction because `python-docx`/`python-pptx`/`pandoc` were not installed; user interrupted before any `.md` output reached disk; the IDE-selected content shown in the conversation context turned out to be an unsaved draft, not a file on disk
- [[daily/2026-06-19.md]] — Session (20:59): Full structured catalog produced and committed to `rop/РОП_источники_данных_X-Trajectory.md` — three source categories (A platform / Б university / В external), ten K1–K10 cross-analytics combinations, Ministry reporting pipeline, 5-sprint roadmap, benefits tables 8.1–8.4; priority investment areas identified as РОП cabinet + 1С/LMS/ОПОП integrations + профстандарты/НРС/ГОСТ-СП ingestion
