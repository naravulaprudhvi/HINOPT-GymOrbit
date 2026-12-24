# Test Report — Hinopt GymOrbit

Report date: 2026-12-24
Environment: Windows (`c:\HINOPT GYMORBIT\Hinopt-GymOrbit`), Node 24.24.0, local Supabase (`127.0.0.1:54321`, Postgres `127.0.0.1:54322`), Chrome via Playwright.

## Summary of Executed Checks

| Check | Command | Result | Details |
| --- | --- | --- | --- |
| ESLint | `npm run lint` | **PASS** (exit `0`) | Zero errors, zero warnings |
| TypeScript Strict | `npm run typecheck` | **PASS** (exit `0`) | Zero errors after generating `lib/generated/receipt-fonts.json` and fixing `dir` nullability in `tests/services.test.ts` |
| Unit & Integration (Vitest) | `npm test` | **PASS** (exit `0`) | 2 test files, **11 tests passed** (`tests/domain.test.ts`: 8, `tests/services.test.ts`: 3) |
| Database Security (pgTAP) | `supabase test db` | **PASS** (exit `0`) | 1 file (`supabase/tests/isolation.sql`), **17 tests passed** (run outside sandbox to reach Docker Desktop named pipe) |
| Production Build | `npm run build` | **PASS** (exit `0`) | Next.js 16.5.3 webpack production build succeeded |
| E2E Browser (Playwright) | `npx playwright test --reporter=list` | **PASS** (exit `0`) | **4 tests passed** in 14.0s against local Next.js server & Supabase |
| OpenNext Cloudflare Build | `npm run worker` | **PASS** (exit `0`) | Worker saved to `.open-next/worker.js` |
| Wrangler Dry-Run | `npx wrangler deploy --dry-run --outdir .local/dry-run` | **PASS** (exit `0`) | 58 static assets; Total Upload **8519.52 KiB / gzip 2132.00 KiB** (within Workers Free 3 MiB gzip limit) |
| Dependency Security | `npm audit --audit-level=moderate` | **PASS** (exit `0`) | `found 0 vulnerabilities` |

## Detailed Test Coverage

### Vitest Unit Tests (`tests/domain.test.ts` — 8 passed)
- `wa.me` deep-link recipient encoding and personalized message text
- Rejection of non-international phone numbers
- Spreadsheet formula escaping (`csvCell`)
- Exact raw-byte HMAC-SHA256 verification (`authentic`)
- Rejection of tampered bodies and missing signatures
- Official Meta interactive list menu format (`menu`)
- Web Push endpoint HTTPS domain allowlist & rejection of localhost/spoofed domains
- **Added:** Multilingual PDF receipt generation (`receiptWriter`) with Latin, Devanagari, Telugu, Latin-ext, Greek, Cyrillic, and unsupported fallback glyphs (`₹`, emoji)

### Vitest Integration Tests (`tests/services.test.ts` — 3 passed; local Supabase + mocked provider fetch)
- Unlinked WhatsApp user blocked from private records; 5-minute single-use `LINK` code verified; renewal request routed via shared RPC; duplicate webhook replay deduplicated
- Concurrent payment confirmation leaves 1 paid term, 1 receipt, 1 correction; private PDF returned (`application/pdf`, 1 page) for member with multilingual name; foreign owner receipt returns `404`; **added:** member confirm returns `403`, trainer receipt returns `404`, unassigned trainer workout returns `403`, and `member_directory` ↔ WhatsApp `membership` reply return consistent `active` status and expiry date
- Web Push `503` retry leaves job pending with `attempts = 1`; `410` expired endpoint removes subscription from DB (**simulated provider response, not live device push**)

### pgTAP Database Security Tests (`supabase/tests/isolation.sql` — 17 passed)
- Composite FK rejects cross-gym member attendance (`23503`)
- Owner sees only own gym members (2)
- Direct ledger mutations denied (`42501`)
- Trainer sees only assigned member (1)
- Member sees only own record (1)
- Unpaid check-in denied (`Active membership required`)
- Member cannot confirm payments (`Unauthorized operation`)
- Staff cannot edit owner settings (`Unauthorized operation`)
- Cross-gym command denied (`Unauthorized`)
- Retried confirmation leaves 1 paid term, 1 receipt, 1 confirmation job
- Early renewal preserves all 60 inclusive dates (`days_remaining = 59`)
- Duplicate daily check-in idempotent (1 row)
- Frozen member check-in denied
- Trainer cannot view receipts (0 rows)
- `claim_push_jobs()` denied to authenticated users (`42501`)

### Playwright E2E (`e2e/` — 4 passed, 14.0s)
- `renewal.spec.ts`: front desk registers a new member, records cash payment for that exact member, independently verifies & confirms, downloads PDF receipt, records attendance check-in, and cleans up test rows (5.8s)
- `workspace.spec.ts`: `/api/health` 200, unauthenticated `/api/command` & `/api/receipt/...` 401, unsigned `/api/whatsapp` 403, login page `axe-core` 0 violations, service worker registration & offline fallback page (2.7s)
- `workspace.spec.ts`: owner dashboard loads, opens renewal queue, searches & inspects Mira Shah history (1.1s)
- `workspace.spec.ts`: 390×844 mobile viewport member card, QR visibility, zero horizontal overflow, mobile nav → Receipts (1.8s)

## Defects Found & Resolved During Verification
1. Missing `lib/generated/receipt-fonts.json` broke `tsc --noEmit` (`TS2307`). Generated via `node scripts/fonts.mjs` and wired `"fonts"` script in `package.json`.
2. `app/api/receipt/[id]/route.ts` bypassed `receiptWriter` and replaced non-Latin1 characters with `?`. Updated route to use `receiptWriter`.
3. `lib/receipt-text.ts` did not guard against empty strings or unencodable glyphs (`₹`, emojis). Added `safeWidth` fallback.
4. `components/Operations.tsx` opened `<Modal>` while `busy === true`, causing `<select name="member" defaultValue={focus}>` to lose the selected member and submit payments for the first member alphabetically. Fixed by rendering `{modal && !busy && <Modal ...>}`.
5. `components/Common.tsx` nested `<select>` inside `<label>`, causing `getByLabel('Plan', { exact: true })` to fail once options populated. Switched to `<label htmlFor={id}>` with `useId()` and `.field` CSS layout.
6. Cleaned 1 stray pending Quarterly payment for `Leena Das` left by the initial pre-fix failed E2E run.

## Pending Live / External Verification (NOT YET EXECUTED)
- Hosted Supabase project creation, migrations push, custom SMTP email invitation/reset delivery
- Cloudflare Workers live deployment, custom domain HTTPS, and Workers Free CPU benchmarking on multilingual PDFs
- Physical-device Web Push delivery (Android Chrome & installed iOS/iPadOS 16.4+ Home Screen PWA)
- Supabase Cron live execution against Vault secrets (`scripts/cron.sql`)
- Official Meta WhatsApp Cloud API live webhook handshake & test-number conversation test
