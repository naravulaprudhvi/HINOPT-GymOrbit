# Known Issues & Limitations — Hinopt GymOrbit

Audit date: 2026-12-25

## P0 — External Staging Blockers (Requires Owner Accounts & Approval)
1. **Hosted Supabase staging project not yet created:** Migrations (now 9 files including `202612250001_hardening.sql`), Auth settings, custom SMTP, and `gym-private` bucket need a hosted project.
2. **Cloudflare Workers staging deployment not yet executed:** Bundle builds and dry-runs cleanly (`8521.92 KiB / gzip 2132.79 KiB`); awaiting Cloudflare auth, secrets, HTTPS domain, and deployment approval.

## P1 — Required Before Production
1. **Custom SMTP delivery unverified** (tested via local Mailpit only).
2. **Physical-device Web Push delivery unverified** (Android Chrome & installed iOS/iPadOS 16.4+ Home Screen PWA require HTTPS staging).
3. **Supabase Cron live execution unverified** (`scripts/cron.sql` requires Vault secrets on hosted project).
4. **Mobile HTTPS QR camera scan & `upi://pay` deep link unverified** on real phones.
5. **Workers Free CPU benchmark** for on-demand multilingual PDF receipts unverified on Cloudflare edge.
6. **Live backup & isolated restore drill unexecuted** (local AES-256-GCM encryption script `scripts/backup.mjs` roundtrip is verified; hosted DB/storage dump + restore pending).
7. **Cloudflare WAF rate limiting** not yet enabled at the edge.

## P2 / Minor Technical Notes
1. **Harmless `next start` standalone warning:** `output: 'standalone'` is required for OpenNext Cloudflare compatibility.
2. **OpenNext Windows build note:** CI (`ubuntu-latest`) verifies clean Linux builds.
3. **Static entrance QR:** Gyms needing strong physical presence verification should enable `staff_checkin_only = true` in Gym settings.
4. **Profile/settings `user_id` fallback:** If an invited user hasn't populated `profiles.full_name` yet, `gym_staff_directory` displays their email (to owners) or role title cleanly.

## Deferred Integration (Excluded from Core Blockers)
- **Meta WhatsApp Cloud API:** Preserved and fixture-verified, safely disabled (`WHATSAPP_ENABLED=false`, `WHATSAPP_OPERATOR_AUTHORIZED=false`). Free manual `wa.me` links remain active (`NEXT_PUBLIC_MANUAL_WHATSAPP=true`).

## Resolved in Latest Pass
- SEC-01 (rate limits on `correct_payment`, `messaging_consent`, `disconnect_whatsapp`) — **FIXED**.
- SEC-02 (failed invitation recovery) — **IMPROVED** with returned `userId` & one-click retry.
- SEC-03 (full CSP directives) — **FIXED** and verified zero violations in Playwright.
- Raw staff/trainer UUIDs in owner UI — **FIXED** via `public.gym_staff_directory(g)`.
- Missing trainer, payment rejection, correction, diet PDF, and profile photo tests — **ADDED & PASSING**.
- Missing encrypted backup helper — **ADDED & VERIFIED** (`scripts/backup.mjs`).
- Consecutive CI failures from `202612250003_attendance_and_workouts.sql` (`actor` ambiguity, NULL `trainer_id` / `user_id` 3-valued logic), `tests/attendance-workouts.test.ts` (missing `timezone` and leaked `notification_jobs` cleanup), `AttendanceDesk.tsx` lint/loading guard, `WorkoutDesk.tsx` default Monday exercise row, and `e2e/renewal.spec.ts` option race — **FIXED & VERIFIED** on `fix/stabilize-attendance-workouts` (`6b73eed`, CI run `51761416850`).

## Remaining Manual Approval / External Actions
1. **Merge `fix/stabilize-attendance-workouts` into `main`** after review.
2. **Apply migration `202612250003_attendance_and_workouts.sql` to hosted Supabase (`nikvnbzekwhcqgoshudo`)** with explicit owner approval (`npx supabase@3.8.0 db push`). Do NOT push migrations to hosted DB without verifying backup / target project first.
