# Test Report — Hinopt GymOrbit

Report date: 2026-12-25  
Environment: Windows (`c:\HINOPT GYMORBIT\Hinopt-GymOrbit`), Node 24.24.0, local Supabase (`127.0.0.1:54321`, Postgres `127.0.0.1:54322`), Chrome via Playwright.

## Summary of Executed Checks

| Check | Command | Result | Details |
| --- | --- | --- | --- |
| Migration Apply | `supabase migration up` | **PASS** (exit `0`) | Applied `202612250001_hardening.sql` locally |
| Database Security (pgTAP) | `supabase test db` | **PASS** (exit `0`) | 1 file (`supabase/tests/isolation.sql`), **28/28 tests passed** |
| ESLint | `npm run lint` | **PASS** (exit `0`) | 0 errors, 0 warnings |
| TypeScript Strict | `npm run typecheck` | **PASS** (exit `0`) | 0 errors |
| Unit & Integration (Vitest) | `npm test` | **PASS** (exit `0`) | 2 files, **12/12 tests passed** (`domain`: 8, `services`: 4) |
| Production Build | `npm run build` | **PASS** (exit `0`) | Next.js 16.5.3 webpack build |
| E2E Browser (Playwright) | `npx playwright test --reporter=list` | **PASS** (exit `0`) | 3 specs, **6/6 tests passed** in 26.7s (0 CSP errors) |
| OpenNext Cloudflare Build | `npm run worker` | **PASS** (exit `0`) | Worker saved to `.open-next/worker.js` |
| Wrangler Dry-Run | `npx wrangler deploy --dry-run --outdir .local/dry-run` | **PASS** (exit `0`) | 58 assets; Total Upload **8521.92 KiB / gzip 2132.79 KiB** |
| Backup Encryption Roundtrip | `node scripts/backup.mjs` | **PASS** | AES-256-GCM encrypt → verify → decrypt exact SHA-256 match |
| Dependency Security | `npm audit --audit-level=moderate` | **PASS** (exit `0`) | `found 0 vulnerabilities` (no dependency changes since prior audit) |

## New Coverage Added in This Pass
- **pgTAP (`17 → 28` tests):** `gym_staff_directory` scoping (owner sees name+email, staff sees active trainer name with NULL email, trainer/member see 0 rows), expired member check-in denied, staff blocked from `messaging_consent`/`correct_payment`/`disconnect_whatsapp`, trainer workout allowed for assigned member and denied for unassigned member.
- **Vitest (`11 → 12` tests):** Payment rejection leaves no membership and blocks re-confirmation (`403`); idempotent owner payment correction updates `receipts.snapshot` & writes 1 immutable `payment_corrections` row; trainer private diet PDF upload + member download + foreign owner denial; owner profile photo upload + member download + foreign owner denial; multilingual PDF generation timing verified (`533ms` incl. confirmation/sync assertions, well under 3s cap).
- **Playwright (`4 → 6` tests):** New `e2e/workflows.spec.ts` covers trainer scoped nav + weekly workout update, owner readable staff/trainer names in `Gym settings` and `Add member`, staff/owner payment rejection UI, and zero CSP violations across all checked views.

## Pending Live / External Verification (Not Yet Executed)
- Hosted Supabase migrations, Auth email invites/resets via custom SMTP
- Cloudflare Workers staging deploy, HTTPS check, and multilingual PDF CPU benchmark
- Physical Android Chrome & iOS/iPadOS 16.4+ Home Screen PWA install, Web Push delivery, QR camera scan, and `upi://pay` deep link
- Supabase Cron HTTP `200` execution via Vault secrets
- Live encrypted backup + isolated restore drill on hosted Supabase
- Deferred: Official Meta WhatsApp Cloud API live webhook/test-number check
