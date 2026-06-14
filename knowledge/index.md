# Knowledge Base Index

| Article | Summary | Compiled From | Updated |
|---------|---------|---------------|---------|
| [[concepts/chat-performance-optimization-plan]] | Four-phase plan to optimize Trajectory messaging; Phase 3 complete, Phase 1 partial, Phase 2/4 pending | daily/2026-04-13.md | 2026-04-13 |
| [[concepts/database-indexing-chat-tables]] | Composite indexes on message, conversation, and reaction tables; only channel_messages index created so far | daily/2026-04-13.md | 2026-04-13 |
| [[concepts/s3-presigned-url-caching]] | In-memory TTL cache for S3 presigned URLs; not yet implemented, lru_cache added to _resolve_bucket | daily/2026-04-13.md | 2026-04-13 |
| [[concepts/message-list-virtualization]] | react-virtuoso GroupedVirtuoso implemented in Channels.tsx and DirectMessages.tsx with React.memo | daily/2026-04-13.md | 2026-04-13 |
| [[concepts/sql-reaction-query-optimization]] | JOIN reactions into message queries to eliminate N+1 pattern; async ffmpeg transcoding | daily/2026-04-13.md, daily/2026-04-17.md | 2026-04-17 |
| [[concepts/component-extraction-closure-pitfalls]] | Extracting inline React components to module scope for memo breaks closure bindings | daily/2026-04-13.md | 2026-04-13 |
| [[concepts/sql-filter-pushdown]] | Moving deleted_for filter from Python to SQL reduces data transfer from database | daily/2026-04-13.md | 2026-04-13 |
| [[connections/indexing-and-virtualization]] | Database indexing and frontend virtualization are complementary — cache eviction requires fast re-fetch | daily/2026-04-13.md | 2026-04-13 |
| [[connections/virtualization-and-memoization]] | Virtualization requires memoization; React.memo requires component extraction which breaks closures | daily/2026-04-13.md | 2026-04-13 |
| [[concepts/flutter-migration-planning]] | Feasibility analysis and architecture plan for porting Trajectory React frontend to Flutter (Android/iOS/Desktop) | daily/2026-04-13.md | 2026-04-13 |
| [[concepts/livekit-livestream-channels]] | LiveKit-based live streaming for channels with pub-sub architecture; access control resolved via channel admins, modal overlay | daily/2026-04-14.md | 2026-04-14 |
| [[concepts/livestream-access-control]] | Livestream access control resolved via per-channel admin system; stale cache bug fixed with re-fetch on menu open | daily/2026-04-14.md | 2026-04-14 |
| [[concepts/admin-panel-feature-parity]] | AdminChannels.tsx missing polls, location, media viewer, livestream, voice/video recording vs Channels.tsx | daily/2026-04-14.md | 2026-04-14 |
| [[concepts/react-doctor-lint-patterns]] | useState from prop, 5+ useState, orphaned files, flatmap-filter, mutation invalidation — react-doctor warnings and fixes | daily/2026-04-14.md, daily/2026-04-15.md, daily/2026-04-16.md, daily/2026-05-01.md | 2026-05-01 |
| [[connections/admin-parity-and-access-control]] | Feature parity and access control gaps are co-dependent — admin panel must support both features and their prerequisites | daily/2026-04-14.md | 2026-04-14 |
| [[concepts/shop-parser-architecture]] | Multi-site book parser with 5 publishers (Piter, DMK, BHV, Alpina, Eksmo), SSE streaming, and table view | daily/2026-04-14.md | 2026-04-14 |
| [[concepts/pydantic-422-error-handling]] | Pydantic 422 detail is an array of objects, not a string; frontend must parse detail[0].msg | daily/2026-04-14.md | 2026-04-14 |
| [[concepts/bulk-operation-scalability]] | Large batch operations (100+ URLs) require explicit timeouts and progress feedback; resolved with SSE streaming | daily/2026-04-14.md | 2026-04-14 |
| [[concepts/sse-streaming-parser]] | SSE streaming for shop parser — per-URL progress events replace batch HTTP response for 100+ URL batches | daily/2026-04-14.md | 2026-04-14 |
| [[concepts/inline-table-editing]] | Product table view with inline editing of price, old price, and stock; ruble-to-kopeck conversion on save | daily/2026-04-14.md | 2026-04-14 |
| [[concepts/channel-admin-system]] | Per-channel admin system with channel_admins table, CRUD endpoints, _is_channel_admin() OR-logic helper; re-fetch on menu open | daily/2026-04-14.md | 2026-04-14 |
| [[concepts/cross-panel-state-invalidation]] | Stale frontend cache when admin actions in one panel don't reflect in another; re-fetch on interaction pattern | daily/2026-04-14.md | 2026-04-14 |
| [[connections/sse-and-bulk-scalability]] | SSE streaming directly solves the bulk operation progress feedback gap identified in the same session | daily/2026-04-14.md | 2026-04-14 |
| [[connections/state-invalidation-and-channel-admins]] | Channel admin system required cross-panel invalidation to work end-to-end — CRUD alone insufficient | daily/2026-04-14.md | 2026-04-14 |
| [[concepts/css-theme-variable-debugging]] | CSS variables like --primary differ across themes; `bg-card text-foreground` is the theme-agnostic pattern for icon buttons | daily/2026-04-15.md, daily/2026-04-22.md | 2026-04-22 |
| [[concepts/react-query-mutation-invalidation]] | useMutation must invalidateQueries for affected keys; 17 instances fixed across ~13 files | daily/2026-04-15.md | 2026-04-15 |
| [[connections/theming-and-component-context]] | Theme variable bugs and closure pitfalls share a root cause: editing the right value in the wrong context | daily/2026-04-15.md | 2026-04-15 |
| [[concepts/shop-quick-buy-flow]] | QuickBuyModal eliminated; PVZ + recipient moved inline to ShopOrderDetail for pending orders with new PATCH endpoint | daily/2026-04-16.md | 2026-04-16 |
| [[concepts/usereducer-migration-pitfalls]] | Automated useState→useReducer replace_all breaks syntax on misaligned brackets; inline callbacks easily missed | daily/2026-04-16.md | 2026-04-16 |
| [[connections/modal-to-inline-pattern]] | Quick-buy modal and product edit modal both eliminated in favor of inline UI on the natural page | daily/2026-04-16.md | 2026-04-16 |
| [[concepts/trajectory-security-audit]] | Comprehensive 28-vulnerability audit: secrets, rate limiting, WS auth, SSRF, SQL LIKE injection, sandbox, CORS, CSP | daily/2026-04-16.md, daily/2026-04-17.md | 2026-04-17 |
| [[concepts/websocket-auth-patterns]] | Three WS auth approaches (query param, subprotocol, first-message); Trajectory migrated from query param to first-message | daily/2026-04-16.md | 2026-04-16 |
| [[concepts/sandbox-hardening]] | resource.setrlimit (256MB RAM, 0 procs, 1MB fwrite) + AST-level blocking of eval/exec/getattr/__dunder__ | daily/2026-04-16.md | 2026-04-16 |
| [[concepts/sql-like-injection-prevention]] | escape_like() helper applied to 30+ ilike calls across 14 files; prevents wildcard injection in LIKE patterns | daily/2026-04-16.md | 2026-04-16 |
| [[connections/security-and-code-quality]] | 28 security fixes maintained python-doctor and react-doctor 100/100 via focused helper extraction | daily/2026-04-16.md | 2026-04-16 |
| [[concepts/industrial-maturity-rating]] | 1-10 quality scale; 9/10 achieved via 10-commit sprint, 10/10 deferred as Stripe-level requiring 6-12 months | daily/2026-04-17.md | 2026-04-17 |
| [[concepts/test-coverage-honesty]] | 107 tests cover ~15-20% of 531 endpoints; parser/admin/livestream/interview AI at 0%; test count ≠ quality proof | daily/2026-04-17.md | 2026-04-17 |
| [[concepts/test-production-environment-gap]] | fakeredis, bcrypt rounds=4, no-SSL in tests create code paths diverging from production | daily/2026-04-17.md | 2026-04-17 |
| [[concepts/n-plus-one-query-systematic-debt]] | 0 selectinload in codebase before fix; first fix on get_user_orders; messages/employer paths pending | daily/2026-04-17.md | 2026-04-17 |
| [[connections/testing-vs-production-validation]] | Test count and test fidelity are independent failure modes; staging + observability is the next validation step, not more tests | daily/2026-04-17.md | 2026-04-17 |
| [[concepts/lms-step-component-architecture]] | Complete rewrite of 6 LMS step types (block/table/quiz/python/sql/notebook) targeting Praktikum-level quality; dual-width layout | daily/2026-04-22.md, daily/2026-04-23.md | 2026-04-23 |
| [[concepts/monaco-editor-self-hosting]] | Monaco Editor migrated from jsdelivr CDN to self-hosted; fixes sourcemap 404s and CSP violations | daily/2026-04-22.md | 2026-04-22 |
| [[concepts/lms-quiz-modes]] | 4 quiz modes (single/multi/input/match) with per-option explanations for educational feedback | daily/2026-04-22.md | 2026-04-22 |
| [[concepts/browser-python-runner]] | Pyodide-based in-browser Python execution with graph output via Recharts; migrated to Web Worker | daily/2026-04-22.md, daily/2026-04-23.md | 2026-04-23 |
| [[connections/self-hosting-and-csp]] | Monaco CDN loading conflicts with CSP from security audit; self-hosting resolves both security and reliability | daily/2026-04-22.md | 2026-04-22 |
| [[concepts/pyodide-web-worker-architecture]] | Pyodide in Web Worker with lazy-load, SharedArrayBuffer interrupt, streaming stdout via postMessage | daily/2026-04-23.md | 2026-04-23 |
| [[concepts/react-array-dependency-trap]] | Array/object in useEffect deps creates infinite loop via reference inequality; fix with useRef | daily/2026-04-23.md | 2026-04-23 |
| [[concepts/monaco-editor-dynamic-height]] | Monaco height="auto" collapses to 0px; fix with lines * lineHeight + padding, clamped [96px, 520px] | daily/2026-04-23.md | 2026-04-23 |
| [[concepts/lms-notebook-platform-features]] | 14 notebook improvements: autosave, per-cell autograde, mentor cell comments, .ipynb import/export | daily/2026-04-23.md | 2026-04-23 |
| [[concepts/llm-course-curriculum-design]] | LLM-from-scratch course: PyTorch-first structure, Agent-reviewer with 5-criterion rubric, 8/10 pass threshold | daily/2026-04-23.md | 2026-04-23 |
| [[concepts/llm-course-reviewer-rubric]] | 5-criterion Agent-reviewer rubric (0-10 scale) with glossary and 8/10 pass threshold for course modules | daily/2026-04-23.md | 2026-04-23 |
| [[connections/web-worker-and-cross-origin-isolation]] | SharedArrayBuffer interrupt needs COOP/COEP headers — interacts with CSP from security audit | daily/2026-04-23.md | 2026-04-23 |
| [[concepts/lms-git-task-github-migration]] | Git-task rewrite: self-hosted bare repos → student GitHub repos via OAuth + REST API; eliminates server git deps | daily/2026-04-24.md, daily/2026-04-25.md | 2026-04-25 |
| [[concepts/github-oauth-provider]] | GitHub OAuth provider: no PKCE, long-lived tokens, non-standard revocation, scope format quirks | daily/2026-04-24.md | 2026-04-24 |
| [[connections/git-task-and-sandbox-elimination]] | GitHub migration eliminates server-side git subprocess execution — stronger security than sandboxing | daily/2026-04-24.md | 2026-04-24 |
| [[concepts/oauth-token-encryption]] | Fernet symmetric encryption of OAuth tokens at rest with KMS_KEK_B64; KMS_PROVIDER abstraction for dev/prod | daily/2026-04-24.md | 2026-04-24 |
| [[concepts/integrations-foundation]] | 5-phase bigtech-grade integrations: OAuth, Calendar Sync, Conferencing, Notifications, Compliance; 147 files, arq-worker | daily/2026-04-24.md | 2026-04-24 |
| [[concepts/deployment-env-propagation]] | Three-failure deployment chain: missing migration → missing encryption key → env var not propagated to Docker container | daily/2026-04-24.md, daily/2026-04-25.md, daily/2026-05-01.md | 2026-06-01 |
| [[connections/integrations-and-oauth-providers]] | GitHub OAuth provider pattern generalized into 5-phase enterprise integrations framework | daily/2026-04-24.md | 2026-04-24 |
| [[concepts/onboarding-form-prefill-pattern]] | useEffect + appliedUserId ref for one-time form prefill from async user data without overwriting edits | daily/2026-05-01.md | 2026-05-01 |
| [[concepts/pydantic-type-coercion]] | Pydantic v2 does not coerce `""` to float; dual-layer defense: frontend isNaN→null + backend field_validator mode=before | daily/2026-05-01.md | 2026-05-01 |
| [[concepts/trajectory-onboarding-flow]] | 6-step student onboarding; flash fixed, INN autofill via DaData, GPA 0–100; pending post-completion redirect | daily/2026-05-01.md | 2026-05-01 |
| [[concepts/dadata-inn-lookup]] | DaData API for INN-based employer company autofill; FNS unreachable; triggers automatically on input | daily/2026-05-01.md | 2026-05-01 |
| [[concepts/auth-loading-state-pattern]] | Render `<Loading />` while `user === null` to prevent routing flash before auth state resolves | daily/2026-05-01.md | 2026-05-01 |
| [[concepts/side-jobs-module]] | Подработки module: open-mode, digital handshake, UUID/INET type bugs fixed; НЭП digital signature (ФЗ-63) planned | daily/2026-05-01.md | 2026-05-01 |
| [[concepts/sqlalchemy-postgresql-type-mapping]] | UUID/INET column type mapping + IPv4Address→str Pydantic coercion for INET; `String` causes silent 500 at runtime | daily/2026-05-01.md | 2026-05-01 |
| [[concepts/trajectory-api-client-pattern]] | `api` is plain fetch object, not axios; `.get()` fails with "not a function"; use `employerApi.ts` as reference | daily/2026-05-01.md | 2026-05-01 |
| [[concepts/nep-digital-signature]] | НЭП (ФЗ-63) digital signature for handshakes: RSA-PSS + SHA-256, server keypair per employer, OTP email confirmation; cut off mid-implementation | daily/2026-05-01.md | 2026-05-01 |
| [[concepts/peer-dependency-pruning-hazard]] | Removing `emoji-mart` broke Rollup build because `@emoji-mart/react` declares it as a peer dep; "unused" analyzers don't traverse peerDependencies | daily/2026-05-30.md | 2026-06-03 |
| [[concepts/react-doctor-diff-scope-pitfall]] | `react-doctor --diff` scans entire dirty working tree, not just task-changed files; score reflects unrelated edits | daily/2026-05-30.md | 2026-06-03 |
| [[concepts/current-user-idor-safe-endpoint]] | `DELETE /api/auth/resume` takes no resource ID; resolves target from `Depends(get_current_user)` only — IDOR impossible by construction | daily/2026-05-30.md | 2026-06-03 |
| [[concepts/trajectory-construction-channels-migration]] | `OBSOLETE_CHANNELS` in db_ddl.py retires legacy `course_*` slugs; 8 new строительные направления channels seeded | daily/2026-05-30.md | 2026-06-03 |
| [[concepts/react-href-xss-validation]] | React auto-escapes text but not `href`; user-controlled URLs need `^https?://` scheme allowlisting to block `javascript:` URIs | daily/2026-05-31.md | 2026-06-03 |
| [[concepts/multi-hr-side-jobs-boundary]] | Multi-HR access deliberately excludes side-jobs — per-employer NDA handshake, escrow, and wallet break under team-wide sharing | daily/2026-05-31.md | 2026-06-03 |
| [[concepts/employer-platform-three-features]] | 3-feature ship 2026-05-31: private side-job chat, candidate profile+resume access, multi-HR; migrations r2s3t4u5v6w7→t4u5v6w7x8y9 | daily/2026-05-31.md | 2026-06-03 |
| [[concepts/employer-mobile-header-pattern]] | Mobile header uses `<Logo icon className="size-7" />`; "Ещё" menu must not duplicate avatar-menu entries; +Подработки entry with `unreadSideJobs` badge | daily/2026-06-01.md, daily/2026-06-02.md | 2026-06-03 |
| [[concepts/recsys-optional-service-hotfix]] | `recsys` moved behind `profiles: [recsys]` in docker-compose; 2026-06-03 follow-up dropped `env_file:` entirely and set backend `recsys_enabled=false` | daily/2026-06-02.md, daily/2026-06-03.md | 2026-06-03 |
| [[concepts/masonry-card-layout]] | `max-w-6xl` + `columns-1 sm:columns-2 xl:columns-3` + `break-inside-avoid`; collapse N single-fact cards into one definition list | daily/2026-06-02.md | 2026-06-03 |
| [[concepts/mobile-layout-double-padding-pitfall]] | Pages inside `EmployerLayout` must not add own `min-h-screen` + `px/py` — layout already applies `p-4 md:p-6 pb-20 lg:pb-4` | daily/2026-06-02.md | 2026-06-03 |
| [[concepts/backend-worker-oom-diagnosis]] | 502 on heavy endpoint + simultaneous WebSocket drop = worker OOM-killed; `/recommendations` model load against 1g `mem_limit` is the culprit on Trajectory | daily/2026-06-03.md | 2026-06-03 |
| [[concepts/docker-compose-env-file-compat]] | Long-form `env_file: [{ required: false }]` needs Compose ≥2.24; older parsers abort the whole `up` — drop `env_file:` when profile-gating | daily/2026-06-03.md | 2026-06-03 |
| [[concepts/remote-divergence-merge-resolution]] | GitHub/GitLab mirror divergence resolved via merge commit (`9562f04`), never force-push to `main` per CLAUDE.md | daily/2026-06-03.md | 2026-06-03 |
| [[concepts/vscode-remote-ssh-oom-symptom]] | VS Code Remote-SSH "extension host terminated 3 times" on a constrained VM is `vscode-server` being OOM-killed, not an extension crash | daily/2026-06-03.md | 2026-06-03 |
| [[concepts/trajectory-roadmap-feature]] | «Моя траектория» roadmap.sh-style learning path: backend orchestrator + LLM prompt, sidebar-footer entry with dashed amber border, zig-zag graph with right-side topic sheet | daily/2026-06-03.md | 2026-06-03 |
| [[concepts/python-doctor-cc-helper-extraction]] | CC<15 hard rule; ternary-chain functions like `build_inputs` (CC=19) refactor by extracting per-field helper — no suppressions per CLAUDE.md | daily/2026-06-03.md | 2026-06-03 |
| [[concepts/native-dialog-showmodal-centering]] | `<dialog open>` is non-modal and UA-positioned; `<dialog>` + `showModal()` enters top layer, auto-centers, traps focus; UA `height: fit-content` trap requires `height: auto; inset: auto` reset | daily/2026-06-03.md, daily/2026-06-13.md | 2026-06-13 |
| [[concepts/tailwind-v4-layer-cascade-pitfall]] | Tailwind v4 emits utilities in `@layer utilities`; unlayered rules beat them — wrap resets in `@layer base`; also: UA `height: fit-content` on `<dialog>` defeats `inset-0` centering — add `height: auto; inset: auto` to the reset | daily/2026-06-13.md | 2026-06-13 |
| [[concepts/react-doctor-not-installed-demo]] | `npx react-doctor` returns a generic demo (`react-example` share link), not a real scan — tool isn't installed in this project; use `tsc --noEmit` + `npm run lint` instead | daily/2026-06-13.md | 2026-06-13 |
| [[concepts/server-app-layer-outage-diagnosis]] | TCP connects but no banner = app-layer death; `Connection timed out during banner exchange` on both :22 and :443 = security group IP block (see also `banner-exchange-timeout-firewall-diagnosis`); Aeza VPS egress IP changed 3× in one session | daily/2026-06-13.md | 2026-06-13 |
| [[connections/dialog-centering-bug-families]] | Four distinct root causes for "my dialog is off-center" (non-modal `<dialog open>`, unlayered CSS reset, `<div role=dialog>` workaround, UA `height: fit-content`) — diagnose before tweaking centering CSS | daily/2026-06-13.md, daily/2026-06-03.md | 2026-06-13 |
| [[concepts/banner-exchange-timeout-firewall-diagnosis]] | Connection timed out during banner exchange on both :22 and :443 = security group/firewall IP block, not app death; Aeza VPS egress IP changed 3× in one session; diagnostic separator from auth failure (`Permission denied`) and app-layer death (TCP connects) | daily/2026-06-13.md | 2026-06-13 |
| [[concepts/dm-ws-peer-identity-pattern]] | `_broadcast_new_dm` helper DRYs WS broadcast + fixes python-doctor `structure/large-file` (>1000 lines); `peer_name`/`peer_avatar` in `new_dm` event enables cold-open DM via profile link; `pendingVacancy` UI was missing despite state existing | daily/2026-06-13.md | 2026-06-13 |
