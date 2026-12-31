# HINOPT GymOrbit — UI/UX, Functional & OWASP ZAP Security Improvement Report

**Date:** 31-12-2026  
**Android Release Bump:** `versionName "1.5.0"`, `versionCode 7` (persistent signing keystore preserved)  
**Scope:** Web app, PWA, Android (`mobile/android`), iOS (`mobile/ios`), and OWASP ZAP security remediation.

---

## 1. Requirement Traceability Summary

| # | Area | Status | Files Changed |
|---|---|---|---|
| 3 | Diet plan card layout (current vs previous, day grid, mobile-friendly) | Implemented | `components/WorkoutDesk.tsx`, `app/style.css` |
| 4 | Member attendance simplified to **Present** (green, `P`) / **Absent** (red, `A`) / neutral blank (no active plan / future) | Implemented | `components/AttendanceDesk.tsx`, `app/style.css` |
| 5 | Check-in / check-out state, 12-hour AM/PM time, session duration | Implemented | `components/AttendanceDesk.tsx`, `lib/date.ts` |
| 6 | Date format standardized to **`DD-MM-YYYY`** & time **`hh:mm AM/PM`** (ISO kept internally) | Implemented | `lib/date.ts`, `Dashboard.tsx`, `Directory.tsx`, `AttendanceDesk.tsx`, `WorkoutDesk.tsx`, `Operations.tsx`, `app/api/receipt/[id]/route.ts` |
| 7 | Workout schedule today indicator & `DD-MM-YYYY` dates | Implemented | `components/WorkoutDesk.tsx` |
| 8 & 22 | Notifications category filter & broadcast grouping (`Delivered / Pending / Failed` + expandable details) | Implemented | `components/Operations.tsx`, `app/style.css` |
| 9 | Profile page structured sections (Profile & contact, Membership, Account & WhatsApp, Notifications) | Implemented | `components/Operations.tsx` |
| 10 & 11 | Merged **Payments & Receipts** navigation (`Payments` & `Receipts` tabs, INR summary strip, receipt number cross-reference) | Implemented | `components/Workspace.tsx`, `components/Operations.tsx`, `e2e/*.spec.ts` |
| 12 | Mobile drawer backdrop tap-to-close, Escape key & background scroll lock | Implemented | `components/Workspace.tsx`, `app/style.css` |
| 13 | Android back button closes dialog → backdrop/drawer → history → login double-back exit | Implemented | `mobile/android/app/src/main/java/com/hinopt/gymorbit/MainActivity.java` |
| 14 | Renewal queue categorized (`Expiring today`, `Within 3 days`, `Within 7 days`, `Expired`), days left, last reminder date, dashboard badge | Implemented | `components/Dashboard.tsx`, `components/Directory.tsx` |
| 15 | **Member Attendance** shortcut on Staff & Trainer dashboards | Implemented | `components/Dashboard.tsx`, `components/Directory.tsx` |
| 16 | Member details modal organized into compact sections + collapsible history | Implemented | `components/Directory.tsx`, `app/style.css` |
| 17 | Attendance filters (search, date range, status, reset filters) | Implemented | `components/AttendanceDesk.tsx` |
| 18 | PDF receipts with verification status, `DD-MM-YYYY` dates, strict `no-store` cache headers | Implemented | `app/api/receipt/[id]/route.ts`, `components/Operations.tsx` |
| 19 | Membership plans grouped into Active / Inactive sections | Implemented | `components/Operations.tsx` |
| 23 | Gym settings grouped into General & branding, Notifications & WhatsApp, Accounts & roles | Implemented | `components/Operations.tsx` |
| 24 & 25 | Admin panel summary metrics, gym search, and event-type filter on activity log | Implemented | `components/Operations.tsx` |
| 27 | Android version bumped to `1.5.0` (`versionCode 7`), persistent signing config untouched | Implemented | `mobile/android/app/build.gradle` |

---

## 2. OWASP ZAP Security Remediation

1. **Content Security Policy Header Not Set (`10038`):**
   - Root cause: `proxy.ts` excluded `robots.txt`, `sitemap.xml`, and `offline.html` from its matcher, and `next.config.mjs` had no fallback CSP for unmatched paths.
   - Fix: Removed `offline.html|robots.txt|sitemap.xml` from `proxy.ts` matcher so they receive per-request nonce CSP, and added a strict fallback CSP header in `next.config.mjs` (zero `unsafe-eval`, zero `unsafe-inline` in `script-src`).
2. **Cross-Domain Misconfiguration (`10098`):**
   - Audited all `app/**/*.ts`, `app/**/*.tsx`, `lib/*.ts`, `lib/*.mjs`, `proxy.ts`, and `next.config.mjs`. Zero `Access-Control-Allow-Origin` headers are emitted by GymOrbit code. No sensitive API endpoint permits arbitrary cross-origin reads.
3. **Cache-Control Security (`10049`) & Retrieved from Cache (`10050`):**
   - Updated `proxy.ts` to emit `Cache-Control: private, no-store, max-age=0, must-revalidate` and `Pragma: no-cache` on all dynamic HTML responses (login, authenticated views, error/404 pages), keeping `/_next/static/*` and public assets cacheable.
   - Updated `app/api/receipt/[id]/route.ts` to emit `Cache-Control: private, no-store, max-age=0`, `Pragma: no-cache`, `Vary: Authorization, Cookie`.
   - `public/sw.js` caches only public `/offline.html`.
4. **Modern Web Application (`10109`):**
   - Classified as informational framework detection. No code change required.

---

## 3. Actual Local Verification Results (31-12-2026)

| Check | Result |
|---|---|
| `npm run lint` (`eslint .`) | **PASS** (0 errors) |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| `npm test` (unit suites: `domain.test.ts`, `email-onesignal.test.ts`) | **19/19 PASS** |
| `npm test` (DB integration suites: `attendance-workouts`, `services`, `simulator`) | **BLOCKED locally** (Docker/local Supabase not running) — run via GitHub Actions |
| `npm run build` (`next build --webpack`) | **PASS** (TypeScript 3.8s, 9 routes built cleanly) |
| GitHub Actions `Verify GymOrbit` (`52951509741`, commit `91b9d17`) | **PASS** (ESLint, TS, 40/40 pgTAP, 29/29 Vitest, 37/37 Playwright Chromium E2E, OpenNext Worker, Wrangler dry run) |
| GitHub Actions `QA Security & Load (Isolated)` (`52951509749`, commit `91b9d17`) | **PASS** (k6 baseline `1,767` reqs / `p95 5.08ms` / `0%` err; k6 5-role `1,245` reqs / `p95 15.33ms` / `0%` err; DB integrity PASS; OWASP ZAP **65 PASS / 0 FAIL / 3 WARN**) |
| GitHub Actions `Build Android (APK & AAB)` (`52950508990`, commit `60d9e18`) | **PASS** (signed `v1.5.0` / `versionCode 7` APK & AAB using persistent keystore; downloaded to `.local/android-builds/v1.5.0/app-debug.apk`) |
| GitHub Actions `Verify iOS Build (Xcode)` (`52951509946`, commit `91b9d17`) | **QUEUED** (fixed `-workspace App.xcworkspace`; waiting on GitHub macOS runner) |
| Firefox & WebKit / Lighthouse | **Not re-run in this pass** (Docker unavailable locally; Chromium 37/37 passed in CI) |
| Physical-device verification (Android/iOS QR, PDF, back-to-home, push, real email OTP) | **Manual / not yet executed on hardware** |

---

## 4. Next Steps to Release

1. Commit and push these verified changes to `main` (or a feature branch) to trigger `Verify GymOrbit`, `Build Android (APK & AAB)` (`v1.5.0` / `versionCode 7`), and `QA Security & Load (Isolated)`.
2. Confirm all CI jobs pass and update `qa-reports/360-qa-report.md` with the fresh OWASP ZAP & k6 run IDs.
3. Install the signed `v1.5.0` APK on a real Android phone and verify the updated drawer, back button, `DD-MM-YYYY` dates, Present/Absent calendar, and PDF receipts.
