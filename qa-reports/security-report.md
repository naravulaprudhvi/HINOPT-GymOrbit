# Security Report — Hinopt GymOrbit QA Pass

Date: 2026-12-25  
Target: `https://hinopt-gymorbit.vercel.app/` & hosted Supabase `nikvnbzekwhcqgoshudo`  
Scope: Safe, non-intrusive production checks + static/supply-chain scans. Intrusive DAST against production was intentionally **NOT RUN** per safety rules.

## Summary
- **Dependency audit (`npm audit --audit-level=moderate`):** **0 vulnerabilities** (PASS)
- **Tracked secret scan (`git grep`):** **CLEAN** — zero private keys, `sb_secret_`, `sbp_`, or JWT literals (PASS)
- **Production security headers (`GET /`):**
  - `Content-Security-Policy`: Present; **excludes `'unsafe-eval'`**; includes `worker-src 'self' blob:`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` (PASS)
  - `Strict-Transport-Security`: Present (`max-age=63072000; includeSubDomains; preload`) (PASS)
  - `X-Frame-Options`: `DENY` (PASS)
  - `X-Content-Type-Options`: `nosniff` (PASS)
  - `Referrer-Policy`: `no-referrer` (PASS)

## Authentication & Authorization Checks
| Check | Result |
| --- | --- |
| Invalid password login | Rejected cleanly (`Invalid login credentials`) |
| Unauthenticated `POST /api/command` | `401` |
| Unauthenticated `POST /api/invite` | `401` |
| Unauthenticated `POST /api/jobs` | `401` |
| Unauthenticated `GET /api/receipt/<id>` | `401` |
| Unauthenticated `GET /api/whatsapp/simulator` | `401` |
| Disabled Meta webhook `POST /api/whatsapp` | `403` |
| Member attempts `wk_plan_save` | `403` |
| Staff attempts `att_correct` | `403` |
| Trainer attempts `GET /api/whatsapp/simulator` | `403` |
| Cross-tenant `owner2` attempts `settings` on Orbit gym | `403` |
| Cross-tenant `owner2` & `trainer1` attempt `GET /api/receipt/<id>` | `404` (both) |
| Attendance RLS (owner/staff/trainer/member/owner2) | **0 leaks** across all 5 roles |

## OWASP ZAP Baseline Scan (Isolated CI — Run `51773912410`)
- **Result:** **`FAIL-NEW: 0 | FAIL-INPROG: 0 | WARN-NEW: 4 | INFO: 0 | PASS: 64`**
- Target: isolated ephemeral `http://127.0.0.1:3000` (never production).
- Warnings (all low/informational — detailed security implications):
  1. **`Non-Storable Content [10049] × 9` (Informational):** Intentionally triggered by `Cache-Control: private, no-store` on authenticated/dynamic responses. **Security implication:** Positive control — prevents shared proxies/CDNs from caching sensitive member PII or receipts. **Action:** Keep as-is.
  2. **`CSP: script-src unsafe-inline [10055] × 6` (Medium/Low framework tradeoff):** Next.js emits inline hydration scripts when nonce-based middleware is not used. **Security implication:** Slightly widens XSS blast radius if an HTML injection existed, though React auto-escaping, Zod validation, `object-src 'none'`, `frame-ancestors 'none'`, and exclusion of `'unsafe-eval'` mitigate risk. **Action:** Plan nonce-based CSP middleware in a future hardening pass; acceptable for client demo.
  3. **`Modern Web Application [10109] × 3` (Informational):** ZAP detected a client-side React/Next.js SPA. **Security implication:** None (spider hint only). **Action:** None required.
  4. **`Cross-Origin-Embedder-Policy Header Missing or Invalid [90004] × 7` (Low/Optional):** COEP (`require-corp`) is omitted. **Security implication:** Only required when using `SharedArrayBuffer` / cross-origin isolation; enabling it prematurely could block Supabase Storage images/blobs. **Action:** Keep omitted unless cross-origin isolation is needed.

## Isolated CI Database & Integration Verification
- **`Verify GymOrbit` ([51773912388](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/51773912388)):** **SUCCESS** — pgTAP (`37/37`), Vitest (`19/19`), Playwright E2E (incl. `BUG-01` rapid sign-out race test), OpenNext Worker, Wrangler dry-run all passed against isolated ephemeral Supabase.

## Security Verdict
**Zero critical, high, or medium security defects.** Safe to approve merge/deploy when ready.
