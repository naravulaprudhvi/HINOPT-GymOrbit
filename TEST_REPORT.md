# Test Report — Hinopt GymOrbit

Report date: 2026-12-25  
Environment: Windows (`c:\HINOPT GYMORBIT\Hinopt-GymOrbit`), Node 24.24.0, local Supabase (`127.0.0.1:54321`, Postgres `127.0.0.1:54322`), Chrome via Playwright.

## Summary of Executed Checks

| Check | Command | Result | Details |
| --- | --- | --- | --- |
| Migration Apply | `supabase migration up` | **PASS** (exit `0`) | Applied `202612250002_whatsapp_simulator.sql` (10 migrations total) |
| Local Demo Refresh | `npm run local` | **PASS** (exit `0`) | Both fictional gyms marked `is_demo = true` |
| Database Security (pgTAP) | `supabase test db` | **PASS** (exit `0`) | `supabase/tests/isolation.sql`: **31/31 tests passed** |
| ESLint | `npm run lint` | **PASS** (exit `0`) | 0 errors, 0 warnings |
| TypeScript Strict | `npm run typecheck` | **PASS** (exit `0`) | 0 errors |
| Unit & Integration (Vitest) | `npm test` | **PASS** (exit `0`) | 3 files, **16/16 tests passed** (`domain`: 8, `services`: 4, `simulator`: 4) |
| Production Build | `npm run build` | **PASS** (exit `0`) | Next.js 16.5.3 webpack build incl. `/api/whatsapp/simulator` |
| E2E Browser (Playwright) | `npx playwright test --reporter=list` | **PASS** (exit `0`) | 4 specs, **8/8 tests passed** in 13.7s (0 CSP errors) |
| OpenNext Cloudflare Build | `npm run worker` | **PASS** (exit `0`) | Worker saved to `.open-next/worker.js` |
| Wrangler Dry-Run | `npx wrangler deploy --dry-run --outdir .local/dry-run` | **PASS** (exit `0`) | 60 assets; **8580.23 KiB / gzip 2148.69 KiB** (within Workers Free 3 MiB gzip limit) |
| Dependency Security | `npm audit --audit-level=moderate` | **PASS** (exit `0`) | `found 0 vulnerabilities` |
| GitHub Actions CI (`f1cf959`) | `Verify GymOrbit` run `51715959839` | **FAIL** (`e2e/simulator.spec.ts`) | Root cause: `scripts/local.mjs` omitted `WHATSAPP_PROVIDER=mock` when generating `.env.local` on clean CI runners |
| GitHub Actions CI (`a59881e`) | `Verify GymOrbit` run `51719792335` | **PASS** (`2m43s`) | `ubuntu-latest`, fixed by adding `WHATSAPP_PROVIDER=mock` in `scripts/local.mjs` |

## CI Hardening Follow-Up (2026-12-25)
- Added explicit `WHATSAPP_PROVIDER=mock`, `WHATSAPP_ENABLED=false`, `WHATSAPP_OPERATOR_AUTHORIZED=false`, and `NEXT_PUBLIC_MANUAL_WHATSAPP=true` to both `scripts/local.mjs` (for newly generated `.env.local` files) and `.github/workflows/ci.yml` (`env:` block).
- Fresh local re-verification executed: pgTAP **31/31**, ESLint PASS, TypeScript PASS, Vitest **16/16**, `next build` PASS, Playwright **8/8** (14.8s), OpenNext Worker build PASS, Wrangler dry-run PASS (`8580.23 KiB / gzip 2148.69 KiB`), `npm audit` **0 vulnerabilities**.
- Note: GitHub Actions emits an informational deprecation annotation for Node 20 runtime targets on `actions/checkout@v4`, `actions/setup-node@v4`, and `supabase/setup-cli@v1` (forced to Node 24 by GitHub runners; non-blocking).

## WhatsApp Simulator & Demo Isolation Verification (`tests/simulator.test.ts` + `e2e/simulator.spec.ts`)
- Mock provider activates cleanly with **zero** `META_*` credentials and **zero** outbound calls to `graph.facebook.com`.
- Non-demo gym (`is_demo = false`), unauthenticated (`401`), trainer (`403`), cross-gym owner (`403`), member impersonating another member (`404` via RLS), and member reset (`403`) all rejected.
- `payments` & `receipts` in demo gyms are auto-stamped `is_demo = true` by PostgreSQL trigger; reclassification to `is_demo = false` raises `P0001`.
- Direct insert to `whatsapp_sim_messages` denied (`42501`).
- Interactive flow verified: `Hi` menu → `సభ్యత్వం` (Telugu) → `request/<plan>` creates real `pending` payment (never auto-confirmed) → owner confirms → `receipts` returns demo receipt card.
- Bulk reminder daily deduplication, simulated delivery failure, retry (`attempts = 2`, `delivered`), and owner reset verified.
- Mobile `390×844` simulator verified with zero horizontal overflow and zero CSP console errors.

## Pending Live External Checks (CLI Login Required on This Workstation)
- Hosted Supabase link (`supabase login` + `supabase link`) & pushing migrations (`202612250003_attendance_and_workouts.sql`) to the dedicated demo project (`nikvnbzekwhcqgoshudo`)
- Cloudflare deploy (`wrangler login` + `wrangler deploy`) & live HTTPS verification
- Physical Android Chrome & iOS/iPadOS 16.4+ PWA install, Web Push, QR camera scan, and `upi://pay` deep link
- Custom SMTP email delivery & live Supabase Cron execution
- Future: Official Meta WhatsApp Cloud API live activation (see `META_PRODUCTION_ACTIVATION.md`)

## Attendance & Workout Scheduling Enhancement (2026-12-25)
- Added migration `supabase/migrations/202612250003_attendance_and_workouts.sql` (multi-category `attendance`, `attendance_corrections`, `workout_templates`, `workout_logs`, `attendance_action`, `workout_command`, updated RLS and `gym_summary`).
- Added `components/AttendanceDesk.tsx`, `components/WorkoutDesk.tsx`, and `lib/workout-templates.ts` (7 starter templates), plus updated `lib/whatsapp-assistant.ts` for structured workout plan retrieval.
- Local verification (Docker Desktop stopped locally, so DB-backed suites run in GitHub Actions CI):
  - `npm run lint`: **PASS** (0 errors, 0 warnings)
  - `npm run typecheck`: **PASS** (0 errors)
  - `npx vitest run tests/domain.test.ts`: **PASS** (9/9 tests)
  - `npm run build`: **PASS** (Next.js 16.5.3 webpack production build)
- Added DB & E2E coverage in `supabase/tests/isolation.sql`, `tests/attendance-workouts.test.ts`, and `e2e/workflows.spec.ts` (executed in GitHub Actions CI).
