# HINOPT GymOrbit — UX Regression Test Report

**Date:** 2026-12-30  
**Target:** Uncommitted local UX changes on `main` (`1b092e3`) against isolated local Supabase (`http://127.0.0.1:54321`)  
**Git state:** Uncommitted only — no commit, push, deployment, or live production data changes performed.

---

## 1. Summary

| Suite / Check | Executed | Passed | Failed | Blocked / Untested | Result |
|---|---:|---:|---:|---:|---|
| ESLint (`npm run lint`) | 1 | 1 | 0 | 0 | **PASS** |
| TypeScript (`npm run typecheck`) | 1 | 1 | 0 | 0 | **PASS** |
| Production Build (`npm run build`) | 1 | 1 | 0 | 0 | **PASS** |
| pgTAP (`npx supabase test db --local`) | 37 | 37 | 0 | 0 | **PASS** |
| Vitest (`npm test`, 4 files) | 19 | 19 | 0 | 0 | **PASS** |
| Playwright E2E (`npm run e2e`, 5 specs) | 18 | 18 | 0 | 0 | **PASS** (24.3s) |
| **Total Automated Assertions/Cases** | **76** | **76** | **0** | **0** | **PASS** |

---

## 2. Defects Found & Fixed During Regression Testing

1. **Payments search & filtering limited to current 25-row page (`components/Operations.tsx`)**
   - **Fix:** Moved search and status filtering server-side to Supabase across all pages (`eq('status', ...)`, PostgREST filter-sanitized `.or(...)` across `plan_name`, `transaction_reference`, `payment_mode`, and matching `member_id`s from `member_directory`). Added 200ms debounce, `{ count: 'exact' }` total count display, `Clear filters` button, and automatic `page = 0` reset when search, filter, or active view changes. Also hid pagination controls on Platform Admin `Gyms` and `Subscriptions` tabs (only `Activity log` paginates).
2. **Missing CSS rules for `.toolbar` and `.tabs` (`app/style.css`)**
   - **Fix:** Added flex layout, spacing, wrapping, and active-state styles for Payments `.toolbar` and Platform Admin `.tabs`.
3. **Dark-mode contrast defect on `button.danger` (`app/style.css`)**
   - **Fix:** Added `[data-dark=true] button.danger` (`#f4a399` text, `#7e352c` border, `#3b1f1c` hover background) to prevent low-contrast dark-red-on-dark-green and bright-pink hover flash.
4. **Calendar accessible name regression (`components/AttendanceDesk.tsx`)**
   - **Fix:** Restored `"Monthly attendance calendar"` prefix in `aria-label` (`Monthly attendance calendar for <Month Year>`), preserving both screen-reader clarity and existing E2E selector compatibility.
5. **Workout plan modal validation error hidden behind dialog backdrop (`components/WorkoutDesk.tsx`)**
   - **Fix:** Added local `planErr` alert rendered inside the `<dialog>` when saving without selecting a member or entering a plan title.
6. **Implicit `<label>` wrapping `<select>` broke strict label resolution (`components/WorkoutDesk.tsx`)**
   - **Fix:** Switched the `Member` dropdown in the workout plan modal to explicit `htmlFor="wk-member"` / `id="wk-member"`.
7. **Stale E2E expectation for first-member preselection (`e2e/workflows.spec.ts`)**
   - **Fix:** Updated the trainer workflow test to explicitly select `Mira Shah · GO-0010` before saving, aligning with the intentional UX rule of not preselecting a person on consequential actions.
8. **Environment blocker cleared:** A stale 5-day-old `node` process (`PID 5992`) on port `3000` initially caused Playwright timeouts because `reuseExistingServer: true` reused it instead of the fresh build. Stopping it allowed clean execution against the rebuilt app.

---

## 3. Executed & Passed Cases

### Database Security, RBAC, RLS & Multi-Tenant Isolation
- **pgTAP (`supabase/tests/isolation.sql`) — 37/37 PASS**
- **Vitest (`npm test`) — 19/19 PASS**
  - `tests/domain.test.ts` (9/9)
  - `tests/attendance-workouts.test.ts` (2/2): category-based attendance RBAC, duplicate prevention, owner correction audits, templates, workout plans, partial logs, archiving, reassignment, WhatsApp retrieval
  - `tests/simulator.test.ts` (4/4): mock provider gating (zero Meta calls), auth/RBAC/cross-gym/non-demo blocking, English/Telugu interactive menus, pending renewal & demo receipt stamp, bulk reminders/dedupe/retry/reset
  - `tests/services.test.ts` (4/4): WhatsApp link & replay dedupe, concurrent payment confirmation, private PDF receipt, unauthorized caller rejection, rejection/correction idempotency, diet PDF & profile photo protection, push failure retries

### Browser E2E, UX & Responsive (`npm run e2e` — 18/18 PASS)
- `e2e/renewal.spec.ts`: Front desk registers member, confirms cash, downloads receipt, records attendance (**PASS**, 2.5s)
- `e2e/simulator.spec.ts`:
  - Owner runs WhatsApp simulator, retries failure, resets chat (**PASS**, 2.4s)
  - Mobile member uses WhatsApp simulator with zero overflow & Telugu command (**PASS**, 1.1s)
  - Rapid sign-out cancels in-flight fetch without 401 console error (**PASS**, 744ms)
- `e2e/ux-regression.spec.ts` (new):
  - Owner UX: grouped sidebar nav, server-side payments filter + `Clear filters`, axe-core check (excluding `color-contrast`), receipts, role guide, conditional Invite form hiding Member record for non-members, blank Check-in modal (**PASS**, 2.1s)
  - Admin UX: `Gyms`/`Subscriptions`/`Activity log` tabs, demo-default Onboarding with Auth User UID guidance (**PASS**, 920ms)
  - Trainer UX: blank schedule editor shows inline validation inside modal (**PASS**, 849ms)
  - Member UX: card QR explanation, attendance calendar month heading, weekday headings, legend (**PASS**, 844ms)
  - Responsive zero horizontal overflow across key owner views: `320px` (**PASS**), `390px` (**PASS**), `768px` (**PASS**), `1440px` (**PASS**)
- `e2e/workflows.spec.ts`:
  - Trainer manages assigned workout schedule, scoped navigation, self check-in (**PASS**, 1.0s)
  - Mobile member logs partial workout progress & views attendance calendar (**PASS**, 777ms)
  - Owner sees readable staff names & rejects pending payment safely (**PASS**, 1.4s)
- `e2e/workspace.spec.ts`:
  - Authorization (401/403), CSP excludes `unsafe-eval`, `/api/health`, axe-core login page, offline fallback (**PASS**, 999ms)
  - Owner dashboard, member search & renewal queue (**PASS**, 784ms)
  - Mobile member card, QR & navigation (**PASS**, 691ms)

---

## 4. Untested / Blocked / Remaining Notes

- **Automated color-contrast audit on authenticated dark-mode views:** `axe-core` ran with `disableRules: ['color-contrast']` on the Payments view. Full automated contrast checks on both light & dark themes for all 5 roles were **NOT RUN**.
- **Firefox & WebKit cross-browser runs:** Playwright ran on Chromium (`chrome` channel) only; Firefox/WebKit were **NOT RUN** in this local pass.
- **Physical-device tests:** Real camera QR scanning, Android/iOS PWA install, and real push notification delivery require physical devices and were **NOT RUN**.
- **Server-side member search cap:** `Operations.tsx` matches member names/codes from the fetched `member_directory` and sends up to 100 matching `member_id`s in the PostgREST `.or()` clause (sufficient for normal gym queries; very large gyms searching a single letter across >100 matching members would only match the first 100 IDs for name lookup, though `plan_name` and `transaction_reference` remain unrestricted across all rows).
- **Playwright `next start` warning:** Next.js emits a warning because `output: 'standalone'` is set in `next.config.mjs` while Playwright uses `npm run start`; tests pass cleanly, though switching `playwright.config.ts` to run standalone server is optional cleanup.
