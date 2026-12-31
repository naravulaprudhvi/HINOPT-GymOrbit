# HINOPT GymOrbit — Final Security Hardening & 360-Degree QA Report

**Date:** 2026-12-31  
**Final verified commit (`origin/main`):** `70c0447` (`1ee1a28` → `8699c9a` → `70c0447`)  
**Vercel Production:** https://hinopt-gymorbit-1y7u9zkqc-naravulaprudhvi.vercel.app (aliased to https://hinopt-gymorbit.vercel.app/) — **● Ready (41s)**  
**UI Design:** Preserved (zero visual changes).  
**Production Data Safety:** No production data modified; no real payments or real WhatsApp messages initiated.

---

## 1. Completed Security Hardening (Live Verified)

Live HTTP headers from `https://hinopt-gymorbit.vercel.app/`:

- **Nonce-based `script-src`:** `script-src 'self' 'nonce-<per-request>' 'strict-dynamic'` — **`'unsafe-inline'` and `'unsafe-eval'` completely removed from production JavaScript.**
- **Minimized CSS:** `style-src 'self' 'nonce-<per-request>'; style-src-elem 'self' 'nonce-<per-request>'; style-src-attr 'unsafe-inline'` — un-nonced `<style>` elements are blocked.
- **No loopback origins in production:** `localhost` and `127.0.0.1` are excluded whenever `VERCEL_ENV === 'production'`.
- **Single authoritative CSP header:** Static CSP removed from `next.config.mjs`; `proxy.ts` generates a fresh 128-bit random nonce per request and passes `x-nonce` for Next.js 16 SSR hydration.
- **Dev mode preserved:** `NODE_ENV === 'development'` continues to allow `'unsafe-eval'` for Turbopack/React dev tooling.
- **Cache hardening:** All `/api/*` responses return `Cache-Control: private, no-store, max-age=0`, `Pragma: no-cache`, and `Vary: Authorization, Cookie`. `/` returns `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`.
- **Service Worker verified (`public/sw.js`):** Caches only `/offline.html`; never caches `/api/*`, receipts, or HTML documents with stale nonces.

### Justified Remaining Security Exceptions
1. **`style-src-attr 'unsafe-inline'`:** Required for 2 dynamic React `style={{...}}` attributes (attendance bar chart heights in `components/Dashboard.tsx` and tenant `brand_color` border in `components/Operations.tsx`) plus dynamic inline styling applied by `html5-qrcode`. No un-nonced `<style>` tags are allowed.
2. **OWASP ZAP `[90004]` (COEP omitted):** Intentionally omitted because `Cross-Origin-Embedder-Policy: require-corp` can break cross-origin Supabase signed storage images and camera/media blobs.
3. **OWASP ZAP `[10038]` on `/robots.txt` (404):** Harmless static 404 excluded from `proxy.ts` matcher.

---

## 2. Fresh Automated Verification Results

### `Verify GymOrbit` CI — Run `52902388342` (Commit `70c0447`, **SUCCESS**, 3m18s)
| Suite | Executed | Passed | Failed | Result |
|---|---:|---:|---:|---|
| ESLint (`npm run lint`) | 1 | 1 | 0 | **PASS** |
| TypeScript (`npm run typecheck`) | 1 | 1 | 0 | **PASS** |
| pgTAP (`supabase/tests/isolation.sql`) | 40 | 40 | 0 | **PASS** |
| Vitest (all 4 files, incl. hardened CSP unit tests) | 19 | 19 | 0 | **PASS** |
| Playwright Chromium (incl. 3 new specs, 5-role light/dark `axe-core`, `320/390/768/1440px`) | 33 | 33 | 0 | **PASS** |
| OpenNext Cloudflare Worker build + Wrangler dry run | 2 | 2 | 0 | **PASS** |

### `QA Security & Load (Isolated)` — Run `52900951899` (Commit `1ee1a28`, **SUCCESS**, 5m15s)
| Check | Key Metrics | Result |
|---|---|---|
| k6 Baseline (15 VUs / 40s) | 1,767 / 1,767 checks (100%), **43.95 req/s**, `p95` **4.23ms**, **0.00%** errors | **PASS** |
| k6 Authenticated — all 5 roles (15 VUs / 45s) | 1,202 / 1,202 checks (100%), **26.49 req/s**, `p95` **16.3ms**, **0.00%** errors | **PASS** |
| Post-load DB Integrity (`DO $$ ... RAISE EXCEPTION`) | Zero duplicate member/staff/trainer attendance rows | **PASS** |
| OWASP ZAP Baseline Scan (nonce-based CSP) | **64 PASS, 0 FAIL, 4 WARN** — zero `unsafe-inline`/`unsafe-eval` CSP script/style alerts | **PASS** |

---

## 3. Dependency Vulnerability Audit (`npm audit`)

- **Critical:** 0
- **Runtime production dependencies (`dependencies`):** **0 vulnerabilities**
- **Dev-only transitive findings (`devDependencies`):** 7 (4 high, 3 moderate) — `@opennextjs/cloudflare`, `wrangler`, `miniflare`, `ws`, `glob`, `minimatch`, `@isaacs/nonrecursive-glob-match`.
- **Decision:** Not downgraded because `npm audit fix --force` proposes breaking SemVer-major downgrades (`@opennextjs/cloudflare@0.3.0`, `wrangler@3.107.3`) that would break the current Cloudflare Worker build pipeline. Track upstream releases and upgrade safely when compatible versions ship.

---

## 4. Remaining Untested Items

- **Firefox & WebKit re-run after nonce CSP change:** Not re-run in this pass (Docker Desktop unavailable locally). Earlier Chromium/CI run `52902388342` passed 33/33.
- **Physical-device tests:** Real camera QR scanning (Android Chrome & iOS Safari), PWA install/offline fallback, Web Push delivery, and real Safari `Record renewal` dialog check remain manual.

---

## 5. OWASP ZAP Remediation Pass (31-12-2026)

| Alert | Action Taken | Status |
|---|---|---|
| **CSP Header Not Set (`10038`)** | Removed `offline.html\|robots.txt\|sitemap.xml` from `proxy.ts` matcher and added strict fallback CSP (`no unsafe-eval`, `no unsafe-inline` in `script-src`) in `next.config.mjs`. | Applied — pending fresh isolated ZAP re-scan in CI |
| **Cross-Domain Misconfiguration (`10098`)** | Audited entire codebase (`app/`, `lib/`, `proxy.ts`, `next.config.mjs`). Zero `Access-Control-Allow-Origin` headers emitted by app code. | Verified in source — no unsafe CORS headers |
| **Cache-Control Security (`10049`) & Retrieved from Cache (`10050`)** | Added `Cache-Control: private, no-store, max-age=0, must-revalidate` & `Pragma: no-cache` on dynamic HTML in `proxy.ts`, and `Vary: Authorization, Cookie` + `Pragma: no-cache` on PDF receipts in `app/api/receipt/[id]/route.ts`. | Applied — pending fresh isolated ZAP re-scan in CI |
| **Modern Web Application (`10109`)** | Informational technology-detection alert only. No code change required. | Accepted (Informational) |

**Local verification (31-12-2026):** `npm run lint` PASS, `npm run typecheck` PASS, Vitest unit tests 19/19 PASS, `npm run build` PASS. DB-backed Vitest/pgTAP/Playwright/ZAP/k6/Android APK require push to GitHub Actions (Docker Desktop stopped locally).
