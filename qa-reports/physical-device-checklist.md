# Physical-Device Testing Checklist & Free-Tier Production Setup

Date: 2026-12-25  
Target URL: `https://hinopt-gymorbit.vercel.app/`  
Hosted Supabase Project: `nikvnbzekwhcqgoshudo`

> **Do NOT mark commercial production as ready until every item below is executed and evidenced.**

---

## 1. Free-Tier Custom SMTP Setup (Supabase Auth Invitations & Password Resets)

Recommended **free-tier** SMTP provider (no credit card required for free tier):
- **Brevo (formerly Sendinblue)** — 300 emails/day free tier (`smtp-relay.brevo.com`, port `587`, TLS).
- Alternative: **Resend** — 100 emails/day free tier (`smtp.resend.com`, port `465`, SSL/TLS; requires verified sending domain).

### Manual Steps Required from Project Owner (Account Access)
1. Sign up at [https://www.brevo.com/](https://www.brevo.com/) (or [https://resend.com/](https://resend.com/)) and verify your sender email address / domain.
2. Create an SMTP key in **SMTP & API → SMTP**.
3. Open **Supabase Dashboard → Project `nikvnbzekwhcqgoshudo` → Authentication → SMTP Settings**:
   - Enable **Custom SMTP**
   - Enter Host, Port, Username, Password (SMTP key — **never paste into chat or Git**), Sender Email, and Sender Name (`Hinopt GymOrbit`).
4. In **Authentication → URL Configuration**:
   - **Site URL:** `https://hinopt-gymorbit.vercel.app`
   - **Redirect URLs:** `https://hinopt-gymorbit.vercel.app/**`
5. **Verification:** Invite a synthetic test mailbox (`POST /api/invite` or Owner → Staff → Invite) and trigger a password reset; confirm both emails arrive (check inbox & spam) and links redirect back to `https://hinopt-gymorbit.vercel.app`.

---

## 2. Hosted Supabase `pg_cron` & Vault Setup (Requires Owner Approval)

Currently on `nikvnbzekwhcqgoshudo`, `2` queued `notification_jobs` (`payment`, `workout`) remain uncompleted (`completed_at: null`, `0` `notification_logs`).

### Steps to Enable After Approval
1. Open **Supabase Dashboard → Project `nikvnbzekwhcqgoshudo` → Project Settings → Vault**.
2. Create two Vault secrets (never commit values):
   - `gymorbit_origin` = `https://hinopt-gymorbit.vercel.app`
   - `gymorbit_cron_secret` = *exact same value as `CRON_SECRET` in Vercel Production env*
3. Run [scripts/cron.sql](../scripts/cron.sql) in **SQL Editor**:
   - Enables `pg_cron` and `pg_net`
   - Schedules `gymorbit-push` every 5 minutes (`*/5 * * * *`) calling `/api/jobs` with `Authorization: Bearer <gymorbit_cron_secret>`.
4. **Verification Query:**
   ```sql
   select jobid, jobname, schedule, active from cron.job;
   select id, kind, attempts, completed_at from public.notification_jobs order by created_at desc limit 10;
   ```
   Confirm `gymorbit-push` is `active = true` and queued jobs receive `completed_at` timestamps after the next 5-minute tick.

---

## 3. Physical-Device Testing Checklist (Human Execution Required)

| # | Device / Browser | Exact Test Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| 1 | **Android Chrome** (HTTPS) | Visit `https://hinopt-gymorbit.vercel.app/`, sign in as `member1@example.test`, open Chrome menu → **Install app / Add to Home screen**, launch icon. | Opens standalone without browser URL bar; Orbit card & QR render cleanly. | NOT RUN |
| 2 | **Android Chrome** (Offline) | Open installed PWA once, toggle Airplane mode, reload or navigate to `/offline-test`. | Displays friendly offline fallback (`You’re offline`) without blank crash screen. | NOT RUN |
| 3 | **iOS / iPadOS 16.4+ Safari** | Visit URL → Share → **Add to Home Screen**, open standalone icon, sign in as `member1@example.test`. | Standalone layout fits safe area with zero horizontal overflow; QR & calendar visible. | NOT RUN |
| 4 | **Mobile Camera QR (Member)** | Display Entrance QR on desktop (`owner1` → Attendance → Entrance QR); on phone (`member1`), open Attendance → **Scan entrance QR** and allow camera permission. | Scans QR cleanly and records check-in with server timestamp; re-scan does not duplicate. | NOT RUN |
| 5 | **Mobile Camera QR (Staff)** | Display Member QR on phone 1 (`member1`); on phone 2 (`staff1`), open Attendance → **Scan member QR**. | Scans member QR and marks check-in once; duplicate scan is safe. | NOT RUN |
| 6 | **UPI Deep Link Handoff** | On Android/iOS with a UPI app installed, open Renewal / Payment request for a demo member and tap the `upi://pay` link. **Do NOT transfer real money.** | Opens UPI app pre-filled with gym UPI ID & amount; cancel before paying. | NOT RUN |
| 7 | **Web Push Notification** | On installed Android Chrome or iOS 16.4+ Home Screen PWA, enable notifications in Member settings; after `pg_cron` is active, trigger a renewal or workout update. | OS-level push notification arrives on the lock screen / tray; tapping opens GymOrbit. | NOT RUN |
| 8 | **Mobile `320px–390px` UX** | Open **Training plans** → check exercises, start rest timer, save partial progress, resume; inspect **Attendance** calendar. | Clean wrapping, buttons tappable (`>= 44px` comfortable area), zero horizontal scroll. | NOT RUN |
