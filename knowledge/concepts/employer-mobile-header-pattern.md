---
title: "Employer Mobile Header & Menu Pattern"
aliases: [mobile-logo-icon, ещё-menu-dedup, employer-header-parity, mobile-logo-size-7]
tags: [frontend, employer, mobile, ux, navigation, patterns]
sources:
  - "daily/2026-06-01.md"
  - "daily/2026-06-02.md"
created: 2026-06-03
updated: 2026-06-03
---

# Employer Mobile Header & Menu Pattern

The employer mobile header uses the same compact logo treatment as the student mobile header: `<Logo icon className="size-7" />` — the Т-with-arrow icon rather than the full "Траектория" wordmark. The bottom "Ещё" menu deliberately excludes entries that already exist in the avatar menu (Профиль, Настройки, Выйти) to avoid duplicate navigation paths to the same destinations. Established on 2026-06-01 in commits `d7ff107` and `a14b983`.

## Key Points

- Canonical mobile logo: `<Logo icon className="size-7" />` — icon-only, 28px square; reuse this exact form for both student and employer mobile headers
- The full wordmark is reserved for desktop / wide layouts; mobile widths can't accommodate it without crowding the action area
- "Ещё" overflow menu must not duplicate entries from the avatar dropdown (Профиль / Настройки / Выйти) — when both menus exist, profile/settings/logout belong to the avatar menu
- When removing menu entries, also delete the now-orphaned icon imports (`ArrowLeft`, `User`, `SettingsIcon`) and hook imports (`useNavigate`, `logout`) — react-doctor flags orphaned imports
- Keep imports that still serve other menu items: e.g., `UserCog` stayed because it backs the Team item even after profile/settings/logout were removed
- Add "Подработки" entry (icon `Hammer`) with an `unreadSideJobs` count badge — mirrors the existing student `MobileMenu.tsx` entry; badge styling reuses the established `bg-red-500 dark:bg-yellow-400` pattern

## Details

Trajectory's frontend has parallel student and employer surfaces that should feel consistent at the chrome level — header, sidebar, bottom nav. The mobile header is one of the highest-impact consistency targets because it is the first thing a user sees on a phone. Before 2026-06-01 the employer mobile header rendered the full "Траектория" wordmark while the student mobile header used the compact Т-icon. Switching the employer header to match the student pattern (`<Logo icon className="size-7" />`) was a one-line change that brought immediate visual parity. The lesson generalizes: when introducing a new role-specific surface (employer, admin, mentor), copy the chrome from the existing student surface rather than re-deriving it — the patterns are usually correct because they have already survived design iteration.

The "Ещё" menu deduplication addresses a different problem. The employer bottom navigation surfaces an "Ещё" (More) overflow menu for items that don't fit the main tab bar, and the avatar dropdown surfaces account-related actions. Profile, settings, and logout had ended up in both places, creating two paths to the same destinations. The deduplication rule that emerged: when both an avatar dropdown and a "More" menu coexist, profile/settings/logout belong to the avatar menu (the conventional location), and the "More" menu carries only items that don't have a natural home elsewhere (Team, integrations, reports, etc.). Removing the duplicate entries also required pruning their now-unused icon and hook imports — `ArrowLeft`, `User`, `SettingsIcon`, `useNavigate`, `logout` — because react-doctor flags unused imports just as it flags [orphaned component files](react-doctor-lint-patterns.md). Imports that still back surviving menu items (like `UserCog` for the Team entry) must be kept.

A follow-up addition on 2026-06-02 extended the "Ещё" menu with a Подработки entry (icon `Hammer`, badge `unreadSideJobs`), mirroring the student-side `MobileMenu.tsx` which already had this entry from the earlier side-jobs activation. The badge color scheme — `bg-red-500 dark:bg-yellow-400` — was reused verbatim from the student pattern and prior employer notification badges, keeping unread indicators visually identical across roles. The lesson generalizes the broader chrome-parity principle from this article: when the student surface already has a working pattern (entry, icon, badge styling), the employer surface should copy it rather than re-derive.

A related observation from the original 2026-06-01 session: when the employer mobile header was first audited, `react-doctor` reported 91/100, which raised a regression concern. Reproducing the run from the correct working directory with the project config in place gave 100/100. The 91 came from runs without the project's lint config that scanned the whole repo and surfaced 66 pre-existing findings unrelated to the header change. The signal is documented in [[concepts/react-doctor-lint-patterns]] under the `react-example` header check. The behavioral takeaway is the same as for [[concepts/react-doctor-diff-scope-pitfall]]: a doctor score drop should be verified against HEAD without your changes before treating it as a regression.

## Related Concepts

- [[concepts/react-doctor-lint-patterns]] — `react-example` header signal and orphaned-import detection that drove the import cleanup after removing menu entries
- [[concepts/react-doctor-diff-scope-pitfall]] — Same class of false-regression-signal pitfall: a low score can come from scope/config issues rather than your diff
- [[concepts/employer-platform-three-features]] — The broader employer-platform work that this header/menu polish sits within; both push toward employer-side consistency with the established student UX

## Sources

- [[daily/2026-06-01.md]] — Session (11:16): Employer mobile header switched to `<Logo icon className="size-7" />` matching student header (commit `d7ff107`); "Ещё" menu pruned to remove Профиль/Настройки/Выйти duplicates of avatar menu, with orphaned imports (`ArrowLeft`, `User`, `SettingsIcon`, `useNavigate`, `logout`) deleted while keeping `UserCog` for the surviving Team item (commit `a14b983`); 91/100 doctor score traced to a misconfigured run, not a regression
- [[daily/2026-06-02.md]] — Session (14:43 / 16:38): `EmployerMobileMenu.tsx` gained a "Подработки" entry (icon `Hammer`) with an `unreadSideJobs` count badge, matching the student `MobileMenu.tsx` pattern; badge styling `bg-red-500 dark:bg-yellow-400` reused from the student side and prior employer badge work
