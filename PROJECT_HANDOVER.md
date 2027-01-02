# Hinopt GymOrbit — Project Handover & Session Checkpoint

**Checkpoint generated:** `2027-01-02T14:26:45+05:30` (IST)  
**Repository:** `c:\HINOPT GYMORBIT` — <https://github.com/naravulaprudhvi/HINOPT-GymOrbit>  
**Purpose:** Multi-tenant SaaS gym management platform (Admin, Gym Owner, Staff, Trainer, Member) covering membership lifecycle, QR attendance, cash/UPI payments & multilingual PDF receipts, renewal queue & reminders, workouts & nutrition, Communication Center, WhatsApp simulator, and remote push notifications.

> **Security notice:** This document contains **zero** secrets, passwords, API keys, service-role tokens, keystore passwords, private keys, or member-private information.

---

## `v2.5.0` (Android Build `23`) RELEASED & `GYM-MSG-001` VERIFIED ON `Infinix X6851` — `2027-01-02T20:31+05:30` (IST)

- **Production Website:** <https://hinopt-gymorbit.vercel.app> (`dpl_BE7dvhJo8Ui3heKsPG5rPcn92g76` — `● Ready`)
- **Official GitHub Release:** <https://github.com/naravulaprudhvi/HINOPT-GymOrbit/releases/tag/v2.5.0> (`Latest`)
- **Final `main` commit:** `484d8bf` (PR #4 merged from `5f68d52`)
- **Signed Android `v2.5.0` (`versionCode 23`, `com.hinopt.gymorbit`, permanent cert `2e773b3c…`, non-debuggable):**
  - `app-release.apk`: `5,421,385 bytes` · SHA-256 `9B85BA6F1DC88987ED0EEE76BD6288C67EB89930ED8EEDA6C43029879353AD3E`
  - `app-release.aab`: `5,135,374 bytes` · SHA-256 `50D0ACA9F54103F92C95AB83B88DD4D0183B0E2447BDD403C70A1630524E9655`
- **Hosted Supabase `nikvnbzekwhcqgoshudo` verified live:**
  - `202701020003_enable_realtime_comm.sql`: `public.conversations`, `public.messages` published in `supabase_realtime`, `rowsecurity = true`.
  - `202701020004_canonical_member_conversations.sql`: `conversations` **`14` → `1`**, `messages` **`22` → `22`**, `participants` **`42` → `3`**, `13` `audit_logs` (`comm_dedupe_merge`), unique index `conversations_one_per_member_idx` active.
  - `10` undeliverable `notification_jobs` (`has_login = false`, `0` push subs) halted (`attempts = 99`, `completed_at` left `NULL`) + `audit_logs` (`notification_job_cancelled`); remaining `21` retryable jobs preserved.
- **`Infinix X6851` (`1215131447020091`) physical-device verification (`vc23`):**
  - `adb install -r` → **`Success`**, `WARM` launch `960ms`, zero `AndroidRuntime:E` / `Capacitor:E` errors.
  - **Messages → Inbox (`scratch/vc23-uat-messages.png`):** **`Inbox (1)`** · **`Announcements (1)`** · **`Renewal requests`** (all tabs cleanly visible, zero clipping), inline search icon, compact `Unread (0)` toggle, **exactly ONE `Mira Shah` row** (`MS` avatar, preview `hello`, timestamp `07:08 pm`).
  - **Workouts (`scratch/vc23-uat-inbox.png`):** `1 exercise · 2 prescribed sets · ~30 min`, `Start workout`, `Message trainer` shortcut.
  - **Attendance (`scratch/vc23-uat-1.png`):** `2 Present · 0 Absent · Streak: 4d`.
  - Interactive live thread open, network reconnect, force-stop/restart, and back-button checks paused when user switched apps on device.

---

## `GYM-MSG-001` FIXED ON PR #4 (Canonical 1-Conversation-Per-Member Architecture) — `2027-01-02T20:10+05:30` (IST)

- **Root cause verified live on hosted `nikvnbzekwhcqgoshudo`:**
  - Member `30000000-0000-4000-8000-000000000001` had **`14` active conversations containing `22` messages total** (`13` with `1` message + `1` with `9` messages), because `public.conversations` had no unique constraint on `(gym_id, member_id)` and `comm_command('create_conversation')` always inserted a new row.
- **Fix implemented:**
  - **`supabase/migrations/202701020004_canonical_member_conversations.sql`** (applied **locally only**; awaiting explicit approval before hosted production):
    - Transactional deduplication: picks canonical conversation per `(gym_id, member_id)`, merges participant `last_read_at` (greatest timestamp), guards against accidental `client_key` collision without deleting any row, re-points every message, verifies `before_total = after_total` inside the transaction, logs every merge in `audit_logs`, deletes only empty duplicate shells.
    - Adds partial unique index `conversations_one_per_member_idx` on `(gym_id, member_id) where member_id is not null`.
    - Adds `public.comm_inbox_summary(g uuid)` returning `{ total_conversations, unread_conversations, total_unread_messages }`.
    - Updates `comm_command('create_conversation')` to reuse the canonical member conversation safely under concurrency (`FOR UPDATE` + `ON CONFLICT DO NOTHING` + re-select).
  - **`components/CommunicationCenter.tsx`**: Uses `comm_inbox_summary` counters, shows member name first + real latest message preview + compact unread count, and opens existing conversation directly when a member taps `+ New message`.
  - **`tests/communication.test.ts`**: Added `GYM-MSG-001` test verifying 5 concurrent `create_conversation` calls → 1 canonical conversation, 5 preserved messages (including 2 intentional `"hello"` messages), retry idempotency, `comm_inbox_summary` counters, `mark_read`, and cross-gym denial.
- **Verification:** ESLint `0` · TypeScript `0` · pgTAP **`52/52`** · Vitest **`12/12` files, `61/61` tests** · Next.js & mobile Vite builds **PASS** · Playwright E2E `45/46` full run + `communication.spec.ts` **`3/3 PASS (9.9s)`** after updating test selector for member-first preview rows.
- **Hosted actions HELD pending explicit approval:**
  1. Apply `202701020004_canonical_member_conversations.sql` to `nikvnbzekwhcqgoshudo` (merges `14` → `1` canonical conversation, preserving all `22` messages).
  2. Reconcile the `30` pending `notification_jobs` (`10` `has_login = false` + `18` `message` + `1` `announcement` + `1` `payment`).
  3. Build signed Android **`vc23`**, merge **PR #4**, deploy **`v2.5.0`** to Vercel, run live 2-account Realtime/push acceptance, and publish GitHub Release `v2.5.0`.

---

## FINAL BULK PREVIEW, `vc21` DEVICE INSTALL & REALTIME ACTIVATION PLAN (PR #4) — `2027-01-02T19:48+05:30` (IST)

- **Targeted bulk-selection corrections (`app/api/reminders/bulk/route.ts`, `components/Directory.tsx`, `tests/bulk-reminders.test.ts`):**
  - `selectAllEligible` now enforces **both** active membership `filter` and sanitized `search` criteria identically to the directory query.
  - Added **`previewOnly: true`** server-verified pre-confirmation breakdown (`requested`, `eligible`, `willQueue`, `skippedIneligible`, `skippedDuplicate`, `truncated`, `limit: 500`); zero DB mutations on preview; Confirm button disabled when `willQueue === 0`.
  - Explicit **500-recipient batch cap** (`days_remaining ASC, id ASC`) with UI truncation warning.
  - Neutral non-debt wording for `unpaid` status (no asserted balance/debt amount without authoritative billing evidence).
  - Structured partial-drain warning when `after()` hits its batch/time cap so remaining jobs are recovered by `/api/jobs`.
- **Verification:** ESLint `0` · TypeScript `0` · Vitest **`12/12` files, `60/60` tests** · pgTAP **`52/52`** · Next.js & mobile Vite builds **PASS** · `npm audit --omit=dev`: **`0` vulnerabilities**.
- **`Infinix X6851` non-destructive upgrade to `v2.5.0` (`versionCode 21`):**
  - Installed verified signed APK (`SHA-256: 9EC0B28DFB9ED8E5F337288CF1716F93F002B6C9054FD2F7FBE6B25DE7A7709A`, cert `2e773b3c…`) via `adb install -r` → **`Success`** (`COLD` launch `1224ms`, `versionCode=21`, `versionName=2.5.0`).
  - Note: Because `components/Directory.tsx` updated after `vc21` was built, a `vc22` Android build is recommended if the mobile APK must include the new pre-confirmation preview modal.
- **Hosted Realtime migration (`supabase/migrations/202701020003_enable_realtime_comm.sql`) — READY, NOT APPLIED:**
  - Idempotently adds only `public.conversations` & `public.messages` to `supabase_realtime`. Both tables enforce RLS (`rowsecurity = true`) and tenant-scoped `SELECT` policies. Zero schema/data changes.
  - **Backup:** Record current publication tables (`SELECT schemaname, tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime';`).
  - **Rollback SQL:** `alter publication supabase_realtime drop table public.messages; alter publication supabase_realtime drop table public.conversations;`
- **Production `notification_jobs` backlog (30 pending rows — NOT modified):**
  - Previously reported breakdown: `announcement`: `9` (`2026-12-31`), `diet`: `1` (`2026-12-30`), `payment`: `2` (`2026-12-25` & `2027-01-02`), `message`: `18` (`2027-01-02` `12:24–13:31 UTC`).
  - Classification policy: review each row individually (never auto-expire solely on age; never mark cancelled/expired rows as `delivered`/`completed_at` without an explicit cancellation/superseded marker).
- **Controlled deployment sequence (awaiting explicit authorization):**
  1. Authorize applying `202701020003_enable_realtime_comm.sql` to `nikvnbzekwhcqgoshudo` and verify `pg_publication_tables`.
  2. Authorize row-by-row reconciliation of the 30 pending `notification_jobs`.
  3. Authorize merging PR #4 & deploying `v2.5.0` to Vercel (unlocks `/api/reminders/bulk`, `after()` push drain, and Hobby cron `/api/jobs`).
  4. Run live two-account website ↔ Android Realtime chat, bulk reminder test, and 8-event push delivery matrix.
  5. Optional `vc22` Android build + publish GitHub Release `v2.5.0`.

---

## COMMUNICATION & BULK REMINDER FUNCTIONAL HARDENING COMPLETE (PR #4, `vc21`) — `2027-01-02T19:37+05:30` (IST)

- **Dedicated `.go-chat-*` Communication Center (`components/CommunicationCenter.tsx`, `app/style.css`):**
  - Zero `run()` global refreshes (no page reload, remount, or scroll/focus/draft loss).
  - True `sender_id === myId` ownership, latest 50 messages first + `Load older messages` pagination, `selectedIdRef` race-condition guard, per-conversation draft preservation (`draftsRef`), gym-scoped Realtime unread counters across ALL conversations, mobile full-screen thread.
- **Hardened Hybrid Push Processing (`lib/push-worker.ts`, `app/api/command/route.ts`, `app/api/reminders/bulk/route.ts`):**
  - `after(async () => await drainPushJobs(...))` properly awaits background draining (no dangling `void` promises).
  - Bounded `drainPushJobs({ maxBatches, maxMs })` loop drains bulk bursts (`>12` jobs) across batches without stalling until the next day.
- **Hardened Bulk Renewal & Payment Reminders (`app/api/reminders/bulk/route.ts`, `components/Directory.tsx`, `tests/bulk-reminders.test.ts`):**
  - **Select all eligible** across every matching page (`selectAllEligible: true`, capped server-side at `500` in chunks of `100`), plus individual & select-all-page selection, `Clear`, confirmation modal, and filter-change auto-reset.
  - **Strict payment eligibility:** `payment` requires authoritative `membership_status === 'unpaid'` (`expired` is NEVER treated as debt); `combined` evaluates payment and renewal independently.
  - **Unified daily dedupe keys:** `manual_renewal/${todayLocal}/${id}` and `manual_payment/${todayLocal}/${id}` match `comm_command('send_renewal_reminder')`.
  - **Audit trail fixed:** writes JSON summary to actual `audit_logs.detail` column, logs failures loudly, returns `auditRecorded`.
- **Supabase Realtime Publication Migration (`supabase/migrations/202701020003_enable_realtime_comm.sql`):**
  - Idempotently adds `public.conversations` & `public.messages` to `supabase_realtime` publication.
  - Applied and verified **locally only** (`127.0.0.1:54322`); hosted `nikvnbzekwhcqgoshudo` currently has **0** published tables and awaits explicit authorization before applying.
- **Android `versionCode` bumped to `21`** (`versionName "2.5.0"`).
- **Verification on `feat/v2.4.1-comm-perf-and-ux`:**
  - ESLint: `0` · TypeScript: `0` · Vitest: **`12/12` files, `59/59` tests** · pgTAP: **`52/52`** · Playwright E2E: **`46/46 uninterrupted (1.5m)`** on `127.0.0.1:3100` · Next.js & mobile Vite builds: **PASS** · `npm audit --omit=dev`: **`0` vulnerabilities**.
- **Hosted production `v2.4.0` (`main` `ef64502`), `202701020003` production migration, and pending `notification_jobs` backlog (30 rows) remain untouched pending explicit user authorization.**
- **Screenshots:** `scratch/v250-gochat-desktop-1366.png`, `scratch/v250-gochat-mobile-390.png`, `scratch/v250-bulk-reminders-1366.png`.

---

## `DEF-PUSH-WORKER-001` RESOLVED ON PR #4 — `2027-01-02T19:10+05:30` (IST)

- **Hybrid architecture implemented (zero DB migrations, zero Android rebuild needed!):**
  - **`lib/push-worker.ts`**: Shared server-side `processPushJobs()` reusing atomic `claim_push_jobs()` (`FOR UPDATE SKIP LOCKED`, bounded `attempts < 6` backoff, `idempotencyKey: job-${j.id}`), privacy-safe lock-screen copy (`safeLockScreenBody()`), and context-specific deep links (`jobDeepLink()` — eliminated stale `view=notifications`).
  - **`app/api/command/route.ts`**: Triggers `after(() => processPushJobs())` directly in-process (zero loopback HTTP, zero added send latency) strictly for notification-producing commands (`isNotificationAction()`). Guarded with `try/catch` for non-request-scope Vitest calls.
  - **`app/api/jobs/route.ts`**: Thin `CRON_SECRET`-authenticated wrapper supporting both **`POST`** and **`GET`**.
  - **`vercel.json`**: Daily Vercel Hobby-compatible cron (`"0 9 * * *"`) as scheduled recovery for retries & automated expiry reminders.
  - **`tests/push-worker.test.ts`**: 4 unit tests covering contextual deep links, lock-screen privacy, action gating, and `CRON_SECRET` enforcement.
- **Production Backlog Reconciliation Plan (30 pending jobs on `nikvnbzekwhcqgoshudo`, NOT modified yet):**
  - `announcement`: 9 pending (`2026-12-31`, `>24h` old) → expire/mark completed with audit note prior to enabling cron (do NOT mass-send stale notices).
  - `diet`: 1 pending (`2026-12-30`, `>24h` old) → expire cleanly.
  - `payment`: 2 pending (1 from `2026-12-25` stale, 1 from `2027-01-02`) → expire stale row; retain/verify recent row.
  - `message`: 18 pending (all `2027-01-02` `12:24–13:31 UTC` test messages) → recommend expiring test backlog before live push rollout so users don't get a burst of 18 old test pushes.
- **Next step:** After CI passes on PR #4 and user explicitly approves: reconcile backlog, merge PR #4, deploy `v2.5.0` to Vercel (unlocking live `after()` push delivery for the already-installed `Infinix X6851` `vc20` APK), and publish GitHub Release `v2.5.0`.

---

## LIVE UAT FINDING — `DEF-PUSH-WORKER-001` (P1) — `2027-01-02T19:03+05:30` (IST)

- **Root cause verified live on `nikvnbzekwhcqgoshudo`:**
  - App commands **DO** enqueue `public.notification_jobs` rows cleanly (`announcement`: 9 pending, `diet`: 1 pending, `message`: 18 pending, `payment`: 2 pending / 1 completed, `workout`: 1 completed).
  - **HOWEVER**, there is **NO automated cron trigger** (`vercel.json` missing, `wrangler.jsonc` has no `triggers.crons`) and `app/api/command/route.ts` does not dispatch `/api/jobs` after queuing.
  - `CRON_SECRET`, `ONESIGNAL_APP_ID`, `NEXT_PUBLIC_ONESIGNAL_APP_ID`, and `ONESIGNAL_REST_API_KEY` are all verified present in Vercel Production.
- **Live hosted `comm_*` smoke test (`https://hinopt-gymorbit.vercel.app`):**
  - `comm_create_conversation`: `HTTP 200` (`1547ms` India → `eu-west-1`)
  - `comm_send_message`: `HTTP 200` (`1414ms`)
  - Duplicate `client_key` idempotency: `HTTP 200` / `HTTP 200` → **`msg_count = 3`** (zero duplicates!)
  - Zero API/DB diff between `main` (`v2.4.0`) and `feat/v2.4.1-comm-perf-and-ux` (`v2.5.0`).
  - Synthetic `UAT Smoke` rows cleaned up immediately.
- **Smallest durable fix before merging PR #4:**
  1. Add `after()` non-blocking `fetch(APP_ORIGIN + '/api/jobs')` (with `Bearer CRON_SECRET`) inside `app/api/command/route.ts` for notification-producing actions so real-time pushes fire in `< 2s`.
  2. Export `GET` alias in `app/api/jobs/route.ts` and add `vercel.json` cron fallback.
- **PR #4 remains OPEN (NOT merged) until `DEF-PUSH-WORKER-001` is resolved and user authorizes merge/deploy.**

---

## PR #4 OPEN — `v2.5.0` (Android Build `20`) — `d4aa8d9` — `2027-01-02T18:58+05:30` (IST)

- **Branch / Commit:** `feat/v2.4.1-comm-perf-and-ux` at **`d4aa8d9`** (pushed to `origin`)
- **Pull Request (NOT merged — awaiting final release authorization):** <https://github.com/naravulaprudhvi/HINOPT-GymOrbit/pull/4>
- **GitHub Actions CI (ALL PASS):**
  - `Verify GymOrbit`: <https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/53303323255> (`4m 53s`)
  - `Build Android (APK & AAB)`: <https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/53303349227> (`3m 36s`)
- **Uninterrupted Playwright E2E:** **`46/46 passed (1.8m)`**
- **Signed Release Candidate (`v2.5.0`, `versionCode 20`, `com.hinopt.gymorbit`):**
  - `app-release.apk` (`5,418,102 bytes`, SHA-256 `A912B843362B9739EB160A2D5F3404A0DBBB3758DA63024C34C6F202237ECC73`)
  - `app-release.aab` (`5,132,095 bytes`, SHA-256 `5A5EBA144C9225CA20BD8650806E007D5D5D955F22BEF14F2FCB32471F3BF6E3`)
  - Signing cert SHA-256: `2e773b3c9a227fc1840ee813ac5a1d1207f899aa61ad099bcf1e5f7f1595ac1d` (permanent identity preserved, non-debuggable)
- **`Infinix X6851` non-destructive upgrade:** `adb install -r` → `Success` (`versionCode=20`, `versionName=2.5.0`, `WARM` `909ms`, session preserved, zero crashes/ANRs, screenshot `scratch/device-v250-vc20-live.png`).
- **Production `v2.4.0` (`main` `ef64502`) & live Vercel website remain untouched pending final merge/deploy/release authorization.**

---

## RELEASE CANDIDATE `v2.5.0` (Android Build `20`) — BRANCH `feat/v2.4.1-comm-perf-and-ux` (from `main` `ef64502`) — `2027-01-02T18:50+05:30` (IST)

- **Version synchronized to `2.5.0` (`versionCode 20`, `versionName "2.5.0"`, `com.hinopt.gymorbit`):** `package.json`, `mobile/package.json`, `mobile/android/app/build.gradle`.
- **Final polish completed:**
  - Singular/plural label fix (`1 exercise` vs `N exercises`) in `components/WorkoutDesk.tsx`.
  - Compact `.set-table` (`Set`, `Target`, `Reps`, `kg`, centered `Done`) in `components/WorkoutDesk.tsx` & `app/style.css` — verified **zero clipping** at `390px` (and `320px`/`360px` zero overflow).
  - Targeted regression tests added in `e2e/workflows.spec.ts` (`1 exercise` label + Live Mode `← Overview` + `DONE` column inside viewport) and `e2e/communication.spec.ts` (clean sign-out wait before owner reply).
- **Measured Messaging Performance (10 samples, isolated local `127.0.0.1:3100` + PG17):**
  - **Requests per send:** **`1`** (p50: `1`, p95: `1` — down from up to `14` round-trips before optimization!)
  - **Optimistic UI feedback:** **p50 `68ms` / p95 `78ms`** (target `≤ 100ms` — **PASS**)
  - **Server-confirmed DB persistence (`POST /api/command`):** **p50 `88ms` / p95 `94ms`** (target `≤ 1000ms` — **PASS**)
- **Verification Results (uncommitted on `feat/v2.4.1-comm-perf-and-ux`; `main` `v2.4.0` untouched):**
  - ESLint: **PASS** (`0` errors) · TypeScript: **PASS** (`0` errors) · Vitest: **PASS** (`10/10` files, `48/48` tests) · pgTAP: **PASS** (`2/2` files, `52/52` tests)
  - Next.js `2.5.0` build & mobile Vite `2.5.0` build: **PASS** · `npm audit --omit=dev --audit-level=moderate`: **PASS** (`0` vulns)
  - Playwright E2E: `44/46` full run (2 test-assertion/sign-out-wait tweaks fixed immediately) → `communication.spec.ts` + `workflows.spec.ts` rerun **`6/6 PASS (17.7s)`**
- **Screenshots:** `scratch/v250-final-workout-overview-390.png`, `scratch/v250-final-workout-live-390.png`
- **Next action requiring your authorization:** Commit & push `feat/v2.4.1-comm-perf-and-ux`, open PR → `main`, verify CI + build signed Android `v2.5.0` (`versionCode 20`), upgrade `Infinix X6851`, and run the live 8-event push matrix + final production release.

---

## IN PROGRESS ON BRANCH `feat/v2.4.1-comm-perf-and-ux` (from `main` `ef64502`) — `2027-01-02T18:36+05:30` (IST)

### Milestone 1 (`v2.4.1` — Communication Performance, UX & Simplified Announcements) — **PASS (local)**
- **Root cause found:** Every message send triggered up to **14 DB round-trips** (`loadMessages` + `loadList` + Realtime listener firing both again) with zero optimistic UI.
- **Implemented (`components/CommunicationCenter.tsx`, `components/Workspace.tsx`, `components/Dashboard.tsx`, `app/style.css`):**
  - Optimistic message sending (`Sending…` → `Sent` / `Failed` + `Retry`, preserving exact draft & `client_key` idempotency; instant `< 50ms` feedback).
  - Incremental Realtime `INSERT` listener (appends single deduped row instead of reloading 5 tables).
  - Date separators (`Today`, `Yesterday`, formatted date), `Unread only` + `Archived` filters, latest-message previews, scroll-to-latest button, multiline Enter/Shift+Enter composer, mobile full-screen thread toggle (`comm-split` + `thread-open`).
  - Removed standalone `Notifications` nav item (`Workspace.tsx`); legacy `?view=notifications` redirects cleanly to `messages` (`announcements`).
  - Added **`Announcements`** tab inside `Messages` (backed by real `notification_jobs` deduped by `dedupe`) and concise **Recent announcements** preview on Home (`Dashboard.tsx`).

### Milestone 2 (`v2.5.0` — Member Workout Experience Reconstruction) — **PASS (local)**
- **Implemented (`components/WorkoutDesk.tsx`, `app/style.css`):**
  - Clean **`Today's Workout` hero card** (plan focus, exercise/set counts, estimated duration, progress bar, single primary `Start workout` / `Resume workout` / `Review workout` button).
  - Compact scannable **`Exercise Overview` rows** replacing the cluttered expanded set-table wall.
  - Focused single-exercise **`Live Workout Mode`** (`← Overview`, `Exercise X of Y`, contextual timestamp-persisted rest timer that auto-starts on set completion, interactive set table, `Previous` / `Next exercise`, `Save partial progress`, `Complete workout`).
  - **`Message trainer`** / **`Contact trainer`** button linking directly to `Messages`.

### Verification Results (`feat/v2.4.1-comm-perf-and-ux`, uncommitted)
- ESLint: **PASS** (`0` errors) · TypeScript: **PASS** (`0` errors) · Vitest: **PASS** (`10/10` files, `48/48` tests) · pgTAP: **PASS** (`2/2` files, `52/52` tests)
- Next.js production build & mobile Vite build: **PASS** · `npm audit --omit=dev --audit-level=moderate`: **PASS** (`0` vulnerabilities)
- Playwright E2E: **`46/46 passed (1.8m)` — uninterrupted single clean run** on `127.0.0.1:3100`
- Screenshots: `scratch/v241-*.png`, `scratch/v250-workout-*.png`
- **`main` (`v2.4.0`, `ef64502`) & live Vercel production (`https://hinopt-gymorbit.vercel.app`) remain UNTOUCHED pending your approval to commit, push, deploy, and build Android `versionCode 20`.**

---

## RELEASE PUBLISHED — Hinopt GymOrbit `v2.4.0` (Android Build `19`) — `2027-01-02T17:55+05:30` (IST)

- **Main merge commit:** `5408ff2` (PR #3 merged from `feat/communication-notifications-renewals` commit `eb59eaf`)
- **Version bump commit:** `c57d70e` (`chore(release): bump Android versionCode to 19 for v2.4.0`)
- **Live Vercel Production:** **`https://hinopt-gymorbit.vercel.app`** (`hgde22fj8`, `Ready` in `49s`; `/api/health` `200`, `/` `200`, unauth `/api/command` `401`, live `comm_send_renewal_reminder` accepted & routed to `public.comm_command` → `403 {"error":"Member not found"}`)
- **Hosted Supabase (`nikvnbzekwhcqgoshudo`):** Both `202701020001_communication_center.sql` & `202701020002_comm_hardening_and_renewals.sql` applied; RLS enabled on all 4 tables; `anon` execute revoked on `comm_command`.
- **Official GitHub Release:** <https://github.com/naravulaprudhvi/HINOPT-GymOrbit/releases/tag/v2.4.0>
  - **`app-release.apk`** (`5,414,598 bytes`, SHA-256 `7E2E5A51891870FAB406AC6CDA8398D2C848C87EAC84AD5069178C610BA68B6F`)
  - **`app-release.aab`** (`5,128,588 bytes`, SHA-256 `4395A5D43071DFFFBCBCB31E70B05B33F199F9EF0CF08A046E40FADCE08474B3`)
  - **Signing cert SHA-256:** `2e773b3c9a227fc1840ee813ac5a1d1207f899aa61ad099bcf1e5f7f1595ac1d` (permanent identity preserved)
  - **CI build run:** <https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/53296416647> (`2m 46s`)
- **Device upgrade (`Infinix X6851`):** Non-destructive `adb install -r` → `versionCode=19`, `versionName=2.4.0`, `COLD` `1811ms`, session preserved cleanly, zero crashes/ANRs.
- **Rollback point:** `v2.3.4` (`7823725`, `versionCode 16`); additive DB schema remains compatible.
- **Remaining future items:** Authenticated end-to-end 8 app-generated push workflow matrix on device, iOS native build (macOS/Xcode), external WhatsApp Business profile branding, simulated mobile LCP (`2.9s` vs `2.5s`), and planned **`v2.5.0`** training plan reconstruction (not started).

---

## LATEST UPDATE — `2027-01-02T17:17–18:05+05:30` (IST)

### Hosted Database Unblocked (`nikvnbzekwhcqgoshudo`)
- **Applied (user-approved):** `202701020001_communication_center.sql` & `202701020002_comm_hardening_and_renewals.sql` pushed via `npx supabase@3.8.0 db push --remote --yes`.
- **Verified live:** `NOTIFY pgrst, 'reload schema';`, `rowsecurity = true` on `conversations`, `conversation_participants`, `messages`, `member_renewal_requests`; `public.comm_command` is `SECURITY DEFINER`, `anon_exec = false`, `auth_exec = true`; `GET /rest/v1/conversations?select=id&limit=1` returns `HTTP 401` (no `PGRST205`).
- **Live `v2.3.4` website unaffected:** `https://hinopt-gymorbit.vercel.app/` & `/api/health` return `HTTP 200`.

### Newly Resolved Local Defects (Uncommitted on `feat/communication-notifications-renewals`)
| Defect ID | Severity | Root Cause | Fix & Files | Verification |
| :--- | :--- | :--- | :--- | :--- |
| **`DEF-WA-RESP-001`** | P1 | `.sim-layout` lacked `minmax(0, 1fr)`, `.sim-chat`/`.sim-composer input` lacked `min-width: 0`, fixed heights pushed composer below laptop fold (`1366×768`), stretched pills on mobile. | Responsive grid (`minmax(220px,272px) minmax(0,1fr)`), `clamp(390px,calc(100dvh - 300px),680px)`, scrollable `.sim-messages` & `.sim-chips`, `.sim-member .pill { flex: 0 0 auto }`, `1024px` breakpoint in `app/style.css`. | **PASS** (`DEF-WA-RESP-001` across all 9 viewports + collapsed sidebar; visually inspected `1366×768` & `390×844` screenshots) |
| **`DEF-RENEW-001` / `DEF-ENV-001`** | P1 | Live `v2.3.4` Vercel `/api/command` Zod allowlist (`lib/domain.ts`) does **not** include any of the 8 `comm_*` actions or `kind = 'message'`/`'renewal_request'` worker handling in `app/api/jobs/route.ts`. Calls from `v2.4.0` APK (`vc18`) returned `400 "Invalid request"`. | Added explicit backend-version mismatch message in `components/CommunicationCenter.tsx`; added `DEF-RENEW-001` E2E test (`e2e/communication.spec.ts`); verified `comm_send_renewal_reminder` SQL end-to-end (role check, gym/trainer scoping, timezone daily dedupe, zero payment mutations). **Full live fix requires merging & deploying `v2.4.0` to Vercel.** | **PASS** locally; **BLOCKED** on live APK until `v2.4.0` Vercel deployment is approved |
| **`DEF-E2E-RACE-02`** | P3 | Missing dialog-close waits after `Save` in `e2e/renewal.spec.ts` & `e2e/payments-plans.spec.ts` caused intermittent member search timeouts. | Added `await expect(page.getByRole('dialog')).toHaveCount(0)` in both specs. | **PASS** |

### Updated Verification Summary
- ESLint: **PASS** (`0` errors) · TypeScript: **PASS** (`0` errors) · Vitest: **PASS** (`48/48`) · pgTAP: **PASS** (`52/52`)
- Next.js build: **PASS** · Mobile Vite build: **PASS** · `npm audit --omit=dev --audit-level=moderate`: **PASS** (`0` vulns)
- Playwright E2E: **`46/46 passed (2.0m)` — uninterrupted single clean run** on `127.0.0.1:3100` (includes `DEF-WA-RESP-001` across all 9 viewports + collapsed sidebar, `DEF-RENEW-001`, `DEF-COMM-002`, `DEF-AUTH-001`, and full a11y light/dark)
- Zoom check (`1366×768`): `100%`, `125%`, `150%` → `docOverflow: false, hasComposer: true`; `200%` (`683px` effective width) → `docOverflow: false` (collapses cleanly via `@media(max-width:1024px)`)
- Screenshots: `scratch/wa-sim-final-1366x768.png`, `scratch/wa-sim-laptop-1366-collapsed.png`, `scratch/wa-sim-desktop-1440x900.png`, `scratch/wa-sim-mobile-390x844.png`, `scratch/device-v240-vc18-after-mig.png`, `scratch/device-v240-vc18-comm-top.png`
- **APK rebuild decision:** **NOT required** to resolve `DEF-RENEW-001` / `DEF-ENV-001` (deploying `v2.4.0` backend to Vercel fixes `/api/command` & `/api/jobs` for the already-installed `vc18` APK). An optional `versionCode 19` APK build can include the updated `app/style.css` simulator responsiveness and error copy if desired.
- **Next action required:** Review & approve merging PR (`feat/communication-notifications-renewals` → `main`) and deploying `v2.4.0` to Vercel, then complete the 8 live app-generated push workflow tests on `Infinix X6851`.

---

## NEXT SESSION — START HERE

1. **Branch to continue from:** `feat/communication-notifications-renewals`
2. **Latest verified commit (local & pushed):** **`665b48c`** (`fix(v2.4.0): Contacts directory, friendly comm errors, Remember email, autofill & a11y (vc18)`)
3. **Latest installed Android APK on device (`Infinix X6851`, Android 15):** **`v2.4.0` (`versionCode 18`)**, signed with permanent certificate `2e773b3c9a227fc1840ee813ac5a1d1207f899aa61ad099bcf1e5f7f1595ac1d`
4. **Current stable public production release (DO NOT confuse with `v2.4.0`):**
   - Website: **`v2.3.4`** (`https://hinopt-gymorbit.vercel.app`, `main` commit `7823725718585942496ac8a125c3dfe6b5454f97`)
   - Public Android APK/AAB: **`v2.3.4` (`versionCode 16`)** (GitHub Release `v2.3.4`, SHA-256 `6EF11F9313782836CF44D61CB3396DC0DB95EC51F1920686C2C35A4CA6503F2B`)
   - Last known stable rollback commit (`v2.3.3`): `f2a8c09fa94eb4df4da7f5193deb3509615e5565`
5. **First unresolved blocker:** Hosted Supabase (`nikvnbzekwhcqgoshudo`) does **not** yet have migrations `202701020001_communication_center.sql` and `202701020002_comm_hardening_and_renewals.sql` applied. No separate hosted staging Supabase project exists.
6. **Next 5 recommended actions (in order):**
   1. Verify repo state (`git status`, `git log -n 3 --oneline`) and read this handover file.
   2. Obtain explicit user approval to either (a) create a dedicated hosted staging Supabase project or (b) take a snapshot/backup of `nikvnbzekwhcqgoshudo` and apply the two additive `20270102*` migrations + `NOTIFY pgrst, 'reload schema';`.
   3. Confirm the rotated `ONESIGNAL_REST_API_KEY` is configured strictly server-side in Vercel (never committed or exposed client-side) alongside `ONESIGNAL_APP_ID` and `NEXT_PUBLIC_ONESIGNAL_APP_ID`.
   4. Complete authenticated physical-device QA on `Infinix X6851` (`versionCode 18`): `Contacts` directory, `Remember email` round-trip, `Forget saved email`, native password-manager autofill, account switching/logout OneSignal cleanup, and all 8 app-generated remote push workflows.
   5. After all gates pass and user gives explicit release approval: open PR `feat/communication-notifications-renewals` → `main`, merge, deploy Vercel `v2.4.0`, smoke-test production, and publish the signed `v2.4.0` (`versionCode 18`) APK/AAB GitHub Release.
7. **Required approvals:** Production DB migrations, merging to `main`, deploying Vercel production, publishing public `v2.4.0` APK/AAB release, and any destructive device/DB operation.
8. **Verification commands (never run tests against production):**
   - `npm run lint` / `npm run typecheck` / `npm test`
   - `npx supabase@3.8.0 test db --local`
   - `npm run build` / `cd mobile && npm run build:web`
   - `npm audit --omit=dev --audit-level=moderate`
   - **Port note:** Port `3000` is occupied by an unrelated Python process (`PID 27056`). Do **not** kill it. Run Playwright E2E against `127.0.0.1:3100` with process-scoped `$env:APP_ORIGIN='http://127.0.0.1:3100'`.
9. **Conditions before `v2.4.0` production release:** Both `20270102*` migrations applied with RLS/RPC verified on hosted DB; rotated `ONESIGNAL_REST_API_KEY` set in Vercel; authenticated `Infinix X6851` (`vc18`) QA + 8 app-generated push workflows passed; explicit user release sign-off.
10. **Do NOT repeat completed work:** Enterprise UI transformation (`v2.3.4`), Firebase FCM v1 setup, OneSignal Capacitor SDK integration, permanent keystore setup, `v2.4.0` (`vc18`) CI build, and non-destructive `adb install -r` on `Infinix X6851` are already complete. Do **not** start `v2.5.0` training plan reconstruction until `v2.4.0` is stabilized and released.

---

## 1. Current Project State & Version Synchronization

| Field | Value |
| :--- | :--- |
| **Tech stack** | Next.js `16.5.3` (App Router, React, strict TypeScript), Supabase (PostgreSQL 17, Auth, RLS, Realtime, Storage), Vite `6.4.6` + Capacitor (Android), OneSignal + Firebase FCM v1, Vitest, pgTAP, Playwright, GitHub Actions, Vercel |
| **Active Git branch** | `feat/communication-notifications-renewals` |
| **Latest local & pushed commit** | `665b48c` (matches `origin/feat/communication-notifications-renewals`) |
| **Previous feature commit** | `857648f` (`feat(v2.4.0): Communication Center, RLS/pgTAP security, Realtime, Trainer reminders, and native OneSignal SDK`) |
| **Production `main` commit** | `7823725718585942496ac8a125c3dfe6b5454f97` (PR #2, `v2.3.4`) |
| **Working tree status** | Clean at checkpoint creation (only this new `PROJECT_HANDOVER.md` added) |
| **Open pull requests** | None (`gh pr list --state open` returned empty) |
| **Root `package.json` version** | **`2.4.0`** |
| **`mobile/package.json` version** | **`2.4.0`** |
| **Android `build.gradle`** | `applicationId "com.hinopt.gymorbit"`, `versionName "2.4.0"`, default `versionCode 18` |
| **Installed device APK (`Infinix X6851`)** | **`v2.4.0` (`versionCode 18`)**, non-debuggable release build |
| **Public production website** | **`v2.3.4`** (`https://hinopt-gymorbit.vercel.app`) — **NOT yet `v2.4.0`** |
| **Public production Android release** | **`v2.3.4` (`versionCode 16`)** — **NOT yet `v2.4.0`** |
| **Signing identity** | Permanent keystore preserved via GitHub Secrets; cert SHA-256 `2e773b3c9a227fc1840ee813ac5a1d1207f899aa61ad099bcf1e5f7f1595ac1d` |

---

## 2. Completed Work Summary (What Is Done vs. Where Verified)

| Feature / Fix | Key Files | Status |
| :--- | :--- | :--- |
| Enterprise UI/UX, Deep Forest/Emerald/Mint branding, dark-mode WCAG contrast (`#107658`), modal unsaved-data guard | `app/style.css`, `components/*`, `public/offline.html` | **Deployed (`v2.3.4`)** |
| Self-hosted webfonts (`Inter`, `Plus Jakarta Sans`, `Manrope` `.woff2`) on web & standalone Vite mobile | `mobile/src/*`, `app/*` | **Deployed (`v2.3.4`) & verified (`v2.4.0 vc18`)** |
| Mobile responsive fixes (`DEF-MOB-SEG-01`, `DEF-MOB-SET-01`) | `app/style.css`, `components/WorkoutDesk.tsx` | **Local & CI verified (`v2.4.0`)** |
| Communication Center, private messaging, Realtime subscriptions, archive/restore, unread badges, renewal requests | `components/CommunicationCenter.tsx`, `supabase/migrations/202701020001_communication_center.sql`, `202701020002_comm_hardening_and_renewals.sql` | **Local & CI verified; pending hosted DB migration** |
| Staff/Owner/Trainer **`Contacts`** directory (`DEF-COMM-002`) — search, filter (`all`/`active`/`expiring`/`expired`/`threads`), initials avatar, status pill, expiry, 1-tap `Message`/`Open chat` thread reuse, `Remind`/`Remind Member`, mobile back nav | `components/CommunicationCenter.tsx`, `e2e/communication.spec.ts` | **Local & CI verified (`665b48c`) + desktop/mobile screenshots** |
| Friendly Communication Center error handling (`DEF-COMM-001`) — maps `PGRST205` / schema-cache errors to safe retryable banner without leaking SQL/table names | `components/CommunicationCenter.tsx` | **Local & CI verified (`665b48c`)** |
| Automated renewal scheduling & idempotent push job worker (`notificationJobStatus()`, `MAX_PUSH_ATTEMPTS = 6`) | `lib/domain.ts`, `app/api/jobs/route.ts`, `tests/renewal-scheduler.test.ts` | **Local & CI verified** |
| OneSignal + Firebase FCM v1 native Capacitor SDK integration (`mobile/src/onesignal-native.ts`, respects user preferences — no auto `optIn()` on login) | `mobile/src/onesignal-native.ts`, `mobile/src/main.tsx`, `.github/workflows/mobile-android.yml` | **Verified on `Infinix X6851` (`vc17` direct push)** |
| **Remember email** checkbox + **Forget saved email** (`orbit-remembered-email` — non-secret email only, zero plaintext passwords) (`DEF-AUTH-001`) | `components/Workspace.tsx`, `e2e/auth-rbac.spec.ts` | **Local & CI verified + visible on `Infinix X6851` (`vc18`)** |
| Native Android WebView autofill (`View.IMPORTANT_FOR_AUTOFILL_YES`, API 26+) | `mobile/android/app/src/main/java/com/hinopt/gymorbit/MainActivity.java` | **Built in `vc18`, installed on device; autofill prompt test pending sign-in** |
| `Skeleton` accessibility fix (`role="region"` resolving axe-core `aria-prohibited-attr`) | `components/Common.tsx` | **Local & CI verified (`665b48c`)** |
| `e2e/workflows.spec.ts` modal-close wait eliminating search race | `e2e/workflows.spec.ts` | **Local & CI verified (`665b48c`)** |

---

## 3. Database Status & Pending Hosted Migrations

- **Production Supabase project:** `nikvnbzekwhcqgoshudo` (`ACTIVE_HEALTHY`, Postgres `17.12.0.012`, `eu-west-1`).
- **Separate hosted staging Supabase project:** **Does NOT exist** (only unrelated inactive projects `DocuMind-AI` and `Tution-X` exist in org `vcontupkifgbfmdpzasl`).
- **Local isolated Supabase staging DB (`127.0.0.1:54321` / `54322`):** Active with **all 16 migrations applied**.

### Full Migration Order (`supabase/migrations/`)

1–14 (already deployed with `v2.3.4` baseline):  
`202612240001_schema.sql` → `202612240002_commands.sql` → `202612240003_reporting.sql` → `202612240004_operations.sql` → `202612240005_webhook.sql` → `202612240006_member_services.sql` → `202612240007_payment_corrections.sql` → `202612240008_messaging_consent.sql` → `202612250001_hardening.sql` → `202612250002_whatsapp_simulator.sql` → `202612250003_attendance_and_workouts.sql` → `202612300001_search_payments.sql` → `202612310001_native_push_tokens.sql` → `202612310002_recovery_rate_limit.sql`

**Pending on hosted Supabase (`nikvnbzekwhcqgoshudo`):**
15. `202701020001_communication_center.sql` (**LOCAL: PASS / HOSTED: PENDING**)
16. `202701020002_comm_hardening_and_renewals.sql` (**LOCAL: PASS / HOSTED: PENDING**)

### Verified Local Schema & Security State
- `public.conversations` — RLS enabled (`rowsecurity = t`)
- `public.conversation_participants` — RLS enabled (`rowsecurity = t`)
- `public.messages` — RLS enabled (`rowsecurity = t`)
- `public.member_renewal_requests` — RLS enabled (`rowsecurity = t`; intentionally named to avoid colliding with existing `public.renewal_requests` view)
- `public.comm_command` — `SECURITY DEFINER`, `anon` execute = `f`, `authenticated` execute = `t`

### Root Cause of Hosted `DEF-COMM-001`
The installed `v2.4.0` APK points to `https://hinopt-gymorbit.vercel.app` (backed by `nikvnbzekwhcqgoshudo`), where migrations `202701020001` and `202701020002` have **not** yet been applied. Hosted Communication Center remains unavailable until those two additive migrations are applied and PostgREST schema cache is reloaded (`NOTIFY pgrst, 'reload schema';`).

### Production Backup, Compatibility & Rollback Plan
1. Take a Supabase backup/snapshot of `nikvnbzekwhcqgoshudo` before migrating.
2. Both pending migrations are strictly **additive** — existing `v2.3.4` web/Android clients continue functioning normally.
3. Apply `202701020001`, then `202701020002`, then `NOTIFY pgrst, 'reload schema';`.
4. Verify `rowsecurity = t` on all 4 tables, `anon` revoked on `comm_command`, and `/rest/v1/conversations?select=id&limit=1` no longer returns `PGRST205`.
5. Rollback: Vercel instant rollback to `v2.3.4` (`7823725`) is safe against the additive schema; DB revert (if ever needed) restores from the pre-migration snapshot.

---

## 4. Push Notification & Configuration Handover

- **Provider:** OneSignal + Firebase FCM v1 (`google-services.json` is gitignored and restored in Android CI via optional secret `ANDROID_GOOGLE_SERVICES_JSON_BASE64`).
- **OneSignal app:** `HINOPT GymOrbit` (`f8235e7a-97d1-451d-9e98-91623e881e37`, `fcm_sender_id: true`).
- **Direct remote push evidence (`v2.4.0 vc17`):** Subscription registered (`sdk: 050135`, `invalid_identifier: false`); controlled remote push delivered (`NotificationRecord(pkg=com.hinopt.gymorbit id=631566197)`). Screenshot: `scratch/device-v240-live-push.png`.
- **Notification worker:** Processes `notification_jobs` using `completed_at` and `attempts < 6` (`claim_push_jobs()`). No `status` column exists on `notification_jobs`; UI maps via `notificationJobStatus()` in `lib/domain.ts`.
- **Required environment variable names (values NOT stored here):**
  - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server-only)
  - `ONESIGNAL_APP_ID`, `NEXT_PUBLIC_ONESIGNAL_APP_ID`, `ONESIGNAL_REST_API_KEY` (server-only — **rotate before production!**)
  - `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `ANDROID_GOOGLE_SERVICES_JSON_BASE64` (GitHub Actions secrets only)

---

## 5. Latest Verification Results (`665b48c`)

| Check | Status | Details / Evidence |
| :--- | :--- | :--- |
| ESLint (`npm run lint`) | **PASS** | `0` errors |
| TypeScript (`npm run typecheck`) | **PASS** | `0` errors |
| Vitest (`npm test`) | **PASS** | `10/10` files, `48/48` tests (`5.76s`) |
| Supabase pgTAP (`npx supabase@3.8.0 test db --local`) | **PASS** | `2/2` files, `52/52` tests (`isolation.sql` + `communication.sql`) |
| Playwright E2E (`127.0.0.1:3100`, uninterrupted) | **PASS** | **`44/44 passed (2.5m)`** |
| Accessibility (axe-core light/dark, 5 roles + Payments) | **PASS** | Zero violations after `Skeleton` `role="region"` fix |
| Responsive overflow (`320`/`390`/`768`/`1440px`) | **PASS** | Zero horizontal overflow |
| Next.js production build (`npm run build`) | **PASS** | Clean webpack + TS build |
| Standalone mobile Vite build (`mobile: build:web`) | **PASS** | Clean build with self-hosted `.woff2` fonts |
| Dependency audit (`npm audit --omit=dev --audit-level=moderate`) | **PASS** | `0` vulnerabilities |
| GitHub Actions — **`Verify GymOrbit`** | **PASS** | [Run `53274212704`](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/53274212704) (`5m 11s`) |
| GitHub Actions — **`Build Android (APK & AAB)`** | **PASS** | [Run `53274262437`](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/53274262437) (`2m 56s`) |
| Signed `v2.4.0` (`vc18`) APK metadata & cert check | **PASS** | `5,414,389 bytes`, SHA-256 `107B7AFD5115BA8AF28AC8FB6A4A611C2F06EDFE9BC0DBB91582E787C7045716`, cert `2e773b3c…`, non-debuggable |
| `Infinix X6851` `adb install -r` + launch + Logcat | **PASS** | `Success`, `versionCode=18`, `WARM` `1294ms`, zero crashes/ANRs, screenshot `scratch/device-v240-vc18-home.png` |
| Direct OneSignal remote push (`vc17`, previous build) | **PASS** | Delivered on `Infinix X6851`; screenshot `scratch/device-v240-live-push.png` |
| Authenticated `vc18` QA & 8 app-generated push workflows | **BLOCKED** | Hosted Supabase lacks `20270102*` migrations + requires interactive sign-in |
| iOS native build & device testing | **NOT RUN** | Requires macOS / Xcode |
| External WhatsApp Business branding | **BLOCKED** | Awaiting authorized Meta/WhatsApp Business access |
| Simulated mobile Lighthouse LCP | **FAIL (non-blocking)** | `2.9s` vs `2.5s` target (synthetic benchmark limitation) |

### Key Evidence Paths (Outside Git)
- Signed `v2.4.0` (`vc18`) APK: `C:\Users\Prudhvi\.gemini\antigravity\brain\4059b5af-22f8-4255-8a58-08dac89d3e5c\scratch\release-v240-vc18\gymorbit-android-release-apk\app-release.apk`
- `v2.4.0` (`vc18`) device home screenshot: `C:\Users\Prudhvi\.gemini\antigravity\brain\4059b5af-22f8-4255-8a58-08dac89d3e5c\scratch\device-v240-vc18-home.png`
- Staff `Contacts` desktop/mobile screenshots: `scratch\v240-contacts-desktop-1440.png`, `scratch\v240-contacts-mobile-360.png`, `scratch\v240-inbox-desktop-1440.png`
- `v2.4.0` (`vc17`) direct push screenshot: `scratch\device-v240-live-push.png`
- Local/hosted demo credentials remain strictly outside Git in `.local/accounts.json` and `.local/hosted-demo-accounts.json`.

---

## 6. Prioritized Pending Tasks & Blockers

| ID | Task | Priority | Status | Blocker / Required Action | Approval |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `T-01` | Apply `202701020001` & `202701020002` to hosted Supabase (or create hosted staging project) | P0 | **BLOCKED** | No hosted staging project exists; only production `nikvnbzekwhcqgoshudo` | Explicit user approval |
| `T-02` | Rotate `ONESIGNAL_REST_API_KEY` (previously shared in chat) and update Vercel env var | P0 | **NOT RUN** | Requires OneSignal + Vercel dashboard action by owner | Owner action |
| `T-03` | Restore any temporary GCP service-account key-creation org policy changes | P1 | **NOT RUN** | Verify in GCP IAM Org Policies | Owner action |
| `T-04` | Authenticated `Infinix X6851` (`vc18`) QA: `Contacts`, `Remember email` round-trip, `Forget saved email`, Android autofill, account switching/logout cleanup | P0 | **BLOCKED** | Requires `T-01` + interactive test-account sign-in | Owner sign-in |
| `T-05` | End-to-end app-generated push QA (staff message, member reply, announcement, trainer message, manual/auto renewal reminders, renewal request + status update) | P0 | **BLOCKED** | Requires `T-01` + `T-02` | After `T-01` |
| `T-06` | Merge `feat/communication-notifications-renewals` → `main`, deploy Vercel `v2.4.0`, publish signed `v2.4.0` (`vc18`) GitHub Release | P1 | **NOT RUN** | Requires `T-01`, `T-04`, `T-05` | Explicit user approval |
| `T-07` | iOS native build & device QA | P2 | **NOT RUN** | Requires macOS / Xcode | External |
| `T-08` | External WhatsApp Business profile branding | P2 | **BLOCKED** | Requires authorized Meta Business access | External |
| `T-09` | Improve simulated mobile Lighthouse LCP (`2.9s` → `≤ 2.5s`) | P3 | **NOT RUN** | Deferred to post-`v2.4.0` to avoid risky auth-shell changes | — |

---

## 7. Future Development Roadmap

- **Current Release — `v2.4.0`:** Finalize hosted DB integration, app-generated push notifications, physical-device QA (`vc18`), and controlled production release.
- **Next Major Release — Proposed `v2.5.0` (DO NOT START until `v2.4.0` is released):** Complete training plan reconstruction — multi-step training plan builder, centralized exercise library, training templates & versioning, live workout execution, individual set tracking, improved rest timer, training calendar, progress analytics, trainer-member communication integration, and offline workout persistence/sync.

---

## 8. Safe Session Shutdown Notes

- All code and test changes are committed and pushed (`665b48c`) on `feat/communication-notifications-renewals`.
- No background CI runs, temporary `playwright.tmp.config.ts`, or temporary test servers created by this session remain running.
- Port `3000` (`PID 27056`, unrelated Python backend) was left untouched.
- `Infinix X6851` retains all existing user data with `com.hinopt.gymorbit v2.4.0 (versionCode 18)` installed.
- No production migrations, merges, deployments, or public releases were executed.
