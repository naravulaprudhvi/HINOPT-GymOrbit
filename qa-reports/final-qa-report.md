# Final Independent QA Report — Hinopt GymOrbit

Date: 2026-12-25  
Target URL: [https://hinopt-gymorbit.vercel.app/](https://hinopt-gymorbit.vercel.app/)  
Commit Tested: `67afeec` (`main`)

## Executive Summary
| Metric | Count |
| --- | --- |
| Total Test Cases Recorded | **46** |
| **PASS** | **38** |
| **FAIL** (Low severity UI race only) | **2** (`QA-UI-02`, `QA-UI-03` — same root cause `BUG-01`) |
| **BLOCKED** (Docker stopped / browsers missing) | **3** (`QA-DB-01`, `QA-INT-01`, `QA-XB-01`) |
| **NOT RUN** (optional CLI tools / no intrusive prod scans) | **3** (`QA-LOAD-01`, `QA-DAST-01`, `QA-LH-01`) |
| **Critical / High Defects** | **0** |
| **Medium Defects** | **0** |
| **Low Defects** | **3** (`BUG-01`, `BUG-02`, `BUG-03`) |

> Note: `QA-DB-01` (pgTAP 37/37) and `QA-INT-01` (Vitest 19/19) previously **PASSED** in GitHub Actions CI run [51769732464](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/51769732464), but are honestly marked `BLOCKED` in this local QA run because Docker Desktop was stopped.

## Evidence & Screenshots Captured
- `qa-reports/screenshots/01-login-desktop.png` (`axe-core`: 0 violations)
- `qa-reports/screenshots/02-owner-dashboard.png` (`axe-core`: 0 violations)
- `qa-reports/screenshots/03-owner-attendance.png` (4 tabs: Members, Staff, Trainers, Corrections)
- `qa-reports/screenshots/04-whatsapp-simulator.png` (`WhatsApp Simulation — No Real Messages`)
- `qa-reports/screenshots/05-member-390.png` (`390×844` zero horizontal overflow)
- `qa-reports/screenshots/06-member-320.png` (`320×625` zero horizontal overflow)

## Related Reports
- [test-cases.csv](test-cases.csv) — full 46-row test case matrix
- [bug-report.md](bug-report.md) — defect details & recommended fixes
- [security-report.md](security-report.md) — headers, auth, RBAC, isolation & supply chain
- [performance-report.md](performance-report.md) — observed live response latencies

## Follow-Up QA Continuation Results (2026-12-25)
- **`BUG-01` Fixed Locally (Not Merged/Deployed):** Added `AbortSignal` support to `lib/browser.ts` and abort-on-unmount cleanup to `components/WhatsAppSimulator.tsx` (`eslint` 0, `tsc` 0, `tests/domain.test.ts` 9/9 PASS).
- **Cross-Browser (`QA-XB-01`) — Now PASS (3/3 Engines):**
  - **Chromium:** PASS (`390×844` & `320×625` zero overflow, `0` errors)
  - **Firefox `162.0.1`:** PASS (`390×844` & `320×625` zero overflow, `1` benign CSP notice blocking `'unsafe-eval'`)
  - **WebKit `27.2`:** PASS (`390×844` & `320×625` zero overflow, `0` errors)
- **Lighthouse `12.8.2` (`QA-LH-01`) — Now PASS:** FCP `0.8 s`, LCP `2.3 s`, TBT `80 ms`, CLS `0`, Speed Index `0.9 s`.
- **Still Blocked Locally:** Local Docker/Supabase daemon not running (`QA-DB-01` pgTAP & `QA-INT-01` Vitest integration — previously passed in CI run `51769732464`).
- **Still Not Run:** `k6` load testing & `OWASP ZAP` active/passive DAST (neither CLI installed; prohibited against production).
- **Physical-Device Human Tests Required:** Real Android Chrome & iOS/iPadOS 16.4+ Home Screen PWA install, Web Push delivery, real phone camera QR scan, and `upi://pay` deep link.

## Full Isolated CI Verification (`qa/full-ci-verification` @ `541c560`)
- **`Verify GymOrbit`:** [Run 51773912388](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/51773912388) — **SUCCESS** (pgTAP **37/37**, Vitest **19/19**, Playwright incl. **`BUG-01` rapid sign-out race test**, OpenNext Worker, Wrangler dry-run).
- **`QA Security & Load (Isolated)`:** [Run 51773912410](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/51773912410) — **SUCCESS (`4m04s`)**:
  - **`k6` Baseline (15 VUs, 40s, localhost):** `593` iterations, `1,779` requests, **`0` failures**, `p(95) = 1.75 ms`, `avg = 1.07 ms`.
  - **OWASP ZAP Baseline (localhost):** **`FAIL-NEW: 0 | PASS: 64 | WARN-NEW: 4`** (all informational/header notes).
- **Cross-Browser (`QA-XB-01`):** Chromium **PASS**, Firefox `162.0.1` **PASS**, WebKit `27.2` **PASS** (`390×844` & `320×625` zero overflow).
- **Lighthouse `12.8.2` (`QA-LH-01`):** FCP `0.8 s`, LCP `2.3 s`, TBT `80 ms`, CLS `0`, Speed Index `0.9 s`.
- **Branch status:** Stopped **before** merging `qa/full-ci-verification` into `main` or deploying to production, awaiting your approval.

## Final Production Deployment (`main` @ `0585ed9`)
- **Vercel Production:** [https://hinopt-gymorbit.vercel.app/](https://hinopt-gymorbit.vercel.app/) (`https://hinopt-gymorbit-23z7z5lx2-naravulaprudhvi.vercel.app`, `● Ready` in `42s`).
- **`main` GitHub Actions CI:** [Run 51774741429](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/51774741429) — **SUCCESS (`3m35s`)** (pgTAP **37/37**, Vitest **19/19** incl. concurrent double-confirmation & duplicate check-in prevention, Playwright incl. `BUG-01` race test, OpenNext Worker, Wrangler dry-run).
- **Live `BUG-01` Check:** **`0` console errors** on rapid `WhatsApp demo` → `Sign out`.
- **Live `BUG-02` Latency:** Before `2390 ms` → After warm **`1828 ms` / `1747 ms`** (cold `2625 ms`).
- **Live Smoke:** `/api/health` → `200`, disabled `POST /api/whatsapp` → `403`.
- **Outstanding (not yet complete for full commercial launch):** Authenticated `k6` multi-user load test on isolated staging, physical Android/iOS camera QR / PWA install / Web Push / `upi://pay` deep-link checks, custom SMTP delivery, and live Supabase Cron.

## Authenticated Load, Cron & SMTP Findings (`qa/authenticated-load-cron` @ `48a33c7`)
- **Authenticated Multi-User `k6` Load Test (Run [51775628979](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/51775628979)):**
  - `15` concurrent VUs across all 5 roles, `670` iterations, `1,218` HTTP requests, **`p(95) = 19.40 ms`**, `avg = 9.35 ms`, `max = 79.42 ms`.
  - **Every authorization check passed 100%** (`staff att_correct 403`: 103/103, `member wk_plan_save 403`: 126/126, `owner simulator/summary`: 260/260, `trainer workout_plans`: 180/180, `admin gyms`: 131/131).
  - **PostgreSQL rate limiter verified live under load:** `trainer att_checkin` allowed exactly **`120`** requests and cleanly blocked the remaining `60`!
- **Hosted Supabase Cron (`nikvnbzekwhcqgoshudo`):** **NOT YET ENABLED** — read-only inspection found `2` queued `notification_jobs` (`payment`, `workout`) both with `completed_at: null` and `0` `notification_logs`. Configure `scripts/cron.sql` with Vault secrets before commercial launch.
- **Production Custom SMTP Email Delivery:** **NOT VERIFIED** — local email flows are verified via Mailpit only; live external mailbox delivery requires configuring a custom SMTP provider in Supabase Auth.
- **Physical-Device Verification:** **NOT EXECUTED** (requires human testing on real Android Chrome & iOS/iPadOS 16.4+ devices for PWA install, camera QR scan, `upi://pay` deep link, and Web Push delivery).

## Commercial Blocker Resolution (`qa/authenticated-load-cron` @ `bdf7a20`)
- **`Verify GymOrbit` ([51776377791](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/51776377791)):** **SUCCESS (`2m39s`)**
- **`cron /api/jobs 200`:** **`3/3` PASS** in isolated CI run [51776377817](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/51776377817) after loading `.env.local`.
- **Rate-Limit HTTP Status Fixed:** [app/api/command/route.ts](../app/api/command/route.ts) now returns proper HTTP **`429`** (instead of `403`) on `'Please wait a minute'`. `trainer att_checkin 200 or 429`: **`148/148` PASS** under 15 concurrent VUs.
- **Physical-Device & Owner Setup Guide:** Added [physical-device-checklist.md](physical-device-checklist.md) covering Brevo/Resend free-tier SMTP setup, hosted `pg_cron` + Vault SQL steps, and 8 exact Android/iOS manual test cases.

## Final Production / Client Demo Readiness Verdict
- **Client Demonstration (`https://hinopt-gymorbit.vercel.app/`, `main` @ `0585ed9`):** **GO (Live & Verified)**
- **Commercial Production (real paying customers):** **NO-GO (Pending Owner Infrastructure Actions)** until:
  1. Hosted Supabase `pg_cron` + Vault secrets are enabled on `nikvnbzekwhcqgoshudo` (currently `2` uncompleted `notification_jobs`).
  2. Free-tier custom SMTP (Brevo/Resend) is configured in Supabase Auth and verified with an external test mailbox.
  3. All 8 steps in [physical-device-checklist.md](physical-device-checklist.md) are executed and passed on real Android/iOS devices.
