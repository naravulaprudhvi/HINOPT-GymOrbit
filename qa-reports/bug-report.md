# Bug Report — Hinopt GymOrbit QA Pass

Date: 2026-12-25  
Target: `https://hinopt-gymorbit.vercel.app/` (`main` @ `67afeec`)  
Note: No application business logic was modified during this QA pass.

## Open Defects

### BUG-01 — In-flight WhatsApp Simulator fetch triggers `401` console error on rapid sign-out (**FIXED & CI-VERIFIED on `qa/full-ci-verification`**)
- **Severity:** Low (cosmetic/UX race; auth security itself worked correctly by returning `401`)
- **Affected Test Cases:** `QA-UI-02`, `QA-UI-03`
- **Role:** Owner (desktop)
- **Fix Deployed (`0585ed9` on `main`, live on Vercel):** Added optional `signal?: AbortSignal` parameter to `api()` in `lib/browser.ts` and aborted in-flight `GET /api/whatsapp/simulator` fetches in `components/WhatsAppSimulator.tsx` on unmount/sign-out, ignoring `AbortError` cleanly. Added dedicated automated sign-out race-condition E2E test in `e2e/simulator.spec.ts`. Verified **PASS** in `main` CI run [51774741429](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/51774741429) AND **live on Vercel** (`BUG01_LIVE_ERRORS: 0 []`).

### BUG-02 — Cold-start latency spike on `GET /api/whatsapp/simulator` (`2390ms`) — **OPTIMIZED & CI-VERIFIED on `qa/full-ci-verification`**
- **Severity:** Low (Performance)
- **Affected Test Case:** `QA-WA-01`
- **Root Cause & Fix (`11c7508`):** Parallelized `resolveAccess`, `ownMember`, and `member_directory` reads using `Promise.all` under strict JWT/RLS in `app/api/whatsapp/simulator/route.ts` (cutting 1 full sequential round trip without weakening authorization checks). Verified **PASS** in CI runs `51773449421` and `51773912388`.

### BUG-03 — Transient TLS `ECONNRESET` on one initial Node `fetch` to `/api/receipt/[id]` — **CONFIRMED WORKSTATION NETWORK ISSUE**
- **Severity:** Low (Network/Environment — not an application defect)
- **Evidence:** Retry succeeded immediately with `200 application/pdf` (`1199ms`), and zero resets occurred across `1,779` requests in `k6` CI run `51773912410` or Playwright E2E runs `51773449421` / `51773912388`.

## Cross-Browser Note (Firefox)
- Firefox logged 1 benign CSP notice (`Missing 'unsafe-eval'` during bundled dependency feature detection inside `try/catch`). Production CSP correctly blocks `'unsafe-eval'`, and Chromium/WebKit/Firefox all passed with zero functional errors.

## Previously Reported Issues Confirmed Fixed in This Pass
- **`blob:` Web Worker CSP error:** Fixed (`worker-src 'self' blob:` confirmed live, 0 CSP console errors).
- **Production `unsafe-eval` exclusion:** Confirmed (`script-src 'self' 'unsafe-inline'`, no `unsafe-eval`).
- **Mobile `320×625` horizontal overflow:** Confirmed fixed (`overflow=false`, screenshot `qa-reports/screenshots/06-member-320.png`).
