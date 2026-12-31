# HINOPT GymOrbit — OneSignal Push & Secure Email OTP Setup

This guide covers the **owner-side external configuration** needed to activate live **OneSignal remote push notifications** and **6-digit Supabase SMTP password-recovery OTP emails**.

---

## 1. Environment Variables (Vercel & Local `.env.local`)

| Variable | Visibility | Where to obtain |
|---|---|---|
| `NEXT_PUBLIC_ONESIGNAL_APP_ID` | Public | OneSignal Dashboard → Settings → Keys & IDs → App ID |
| `ONESIGNAL_APP_ID` | Server | Same App ID |
| `ONESIGNAL_REST_API_KEY` | **Secret (server only — never expose in client/mobile)** | OneSignal Dashboard → Settings → Keys & IDs → REST API Key |
| `ONESIGNAL_IDENTITY_JWT_SECRET` | **Secret (optional, server only)** | Enables short-lived HS256 JWT (`jwtToken`) for OneSignal v16 Identity Verification (`login(externalId, jwtToken)`). If unset, falls back to legacy HMAC `identityHash`. |

> Current status (`990d1da`): Web worker (`public/OneSignalSDKWorker.js`, scope `/onesignal/`), client helper (`lib/onesignal-web.ts` with fail-closed token passing), Capacitor plugin (`onesignal-cordova-plugin@5.2.15`), and restart-proof OTP lockout (`202612310002_recovery_rate_limit.sql`) are all implemented and CI-verified. When OneSignal keys are unset, `/api/jobs` safely falls back to existing Web Push (`VAPID_*`) without duplicating notifications, and `/api/onesignal/identity` returns `{ configured: false }`.

---

## 2. OneSignal Multi-Platform Setup (Free Tier)

1. Create a free account at https://onesignal.com → **New App**: `HINOPT GymOrbit`.
2. **Web Push:** Settings → Platforms → **Web** → Site URL: `https://hinopt-gymorbit.vercel.app`.
3. **Android (FCM messaging only — DB & Auth remain Supabase):**
   - In Firebase Console, create a project → Add Android app `com.hinopt.gymorbit`.
   - Download `google-services.json` and place it at `mobile/android/app/google-services.json` (or upload via encrypted CI secret).
   - Generate a Firebase Admin Service Account JSON (for FCM HTTP v1) and upload it in OneSignal → Settings → Platforms → **Google Android (FCM)**.
4. **iOS (APNs):**
   - In Apple Developer Portal → Keys → create an **APNs Auth Key (`.p8`)**.
   - Upload the `.p8` key, Key ID, and Team ID in OneSignal → Settings → Platforms → **Apple iOS (APNs)**.
5. **Identity Verification:** Enable **Identity Verification** in OneSignal Settings → Keys & IDs. Our server endpoint `/api/onesignal/identity` returns the HMAC-SHA256 `identityHash` computed strictly server-side from `ONESIGNAL_REST_API_KEY` and the authenticated Supabase `user.id`.

---

## 3. Supabase Branded Email Templates & 6-Digit Recovery OTP

Templates are ready in `supabase/email-templates/`:
- `confirm-signup.html` — paste into **Authentication → Email Templates → Confirm signup**
- `invite-user.html` — paste into **Authentication → Email Templates → Invite user**
- `recovery-otp.html` — paste into **Authentication → Email Templates → Reset password** *(uses `{{ .Token }}` for the 6-digit OTP!)*
- `password-changed.html` — reference template for security password-change notices

In **Supabase Dashboard → Authentication → Providers → Email**:
- Set **Email OTP Expiration** to **`600` seconds (10 minutes)** (or `300` seconds for 5 minutes).
- Ensure **Custom SMTP** is configured with your authorized sender domain (`noreply@...`).
- Normal login remains **strictly email + password** (OTP is used exclusively in **Forgot password?** via `/api/auth/recovery-verify`).

---

## 4. Verification & Rollback
- **Verify OTP recovery:** Request a code for a real authorized test mailbox (not `@example.test`), confirm the branded 6-digit email arrives, enter the code + strong password, confirm old sessions are revoked, and sign in with the new password.
- **Verify OneSignal:** Trigger `/api/jobs` with `CRON_SECRET` and verify foreground, background, and closed-app delivery on a real device.
- **Rollback:** Remove `ONESIGNAL_REST_API_KEY` from Vercel env vars to revert instantly to Web Push / local Android daily reminders.
