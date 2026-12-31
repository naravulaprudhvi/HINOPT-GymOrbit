# HINOPT GymOrbit — Unified Ecosystem Status & Architecture

**Updated:** 2026-12-31  
**Authoritative Backend:** Supabase PostgreSQL (`nikvnbzekwhcqgoshudo`) + Next.js 16 API Routes (`https://hinopt-gymorbit.vercel.app`)

## 1. Platform Parity Matrix

| Platform | Location | Status | Build / Verification |
|---|---|---|---|
| **Responsive Web App + PWA** | `app/`, `components/`, `lib/` | **Production-live & Verified** | CI `52902388342`: ESLint, TS, 40/40 pgTAP, 19/19 Vitest, 33/33 Playwright Chromium, OpenNext Worker build; ZAP `52900951899`: 64 PASS / 0 FAIL; k6 `p95` 4.23ms / 16.3ms |
| **Android App (Capacitor 7)** | `mobile/android/` | **v1.4.0 (`versionCode 6`) Built & Signed** | Run `52919612346` (**SUCCESS**, 2m32s): persistent GitHub Secrets keystore (SHA-256 `2E:77:3B:3C:…:AC:1D`), AND-001–AND-006 fixes, offline daily reminders, `onesignal-cordova-plugin@5.2.15`. Local APK: `.local/android-builds/gymorbit-v1.4.0-debug.apk`. |
| **iOS App (Capacitor 7)** | `mobile/ios/` | **Scaffolded + OneSignal Synced** | Synced with `onesignal-cordova-plugin@5.2.15` + `remote-notification` + `NSCameraUsageDescription`. `.github/workflows/mobile-ios.yml` configured for `macos-latest` (`workflow_dispatch`). Physical-device signing requires macOS + Apple Developer account. |
| **WhatsApp Business** | `app/api/whatsapp/`, `lib/whatsapp-provider.ts` | **Implemented (Mock-default)** | Free `wa.me` links active; interactive simulator active (`WHATSAPP_PROVIDER=mock`); Meta Cloud API webhook with timing-safe `GET` verify token, `POST` HMAC-SHA256, replay protection, and tenant consent gating ready for credential activation |
| **Payments (Cash & Direct UPI)** | `app/api/command/`, `app/api/receipt/[id]/` | **Production-live & Verified** | Independent staff verification, idempotent request keys, audited corrections, multilingual PDF receipts, tenant-safe `search_payments` RPC. No paid gateway enabled without owner approval |

## 2. Mobile Security & Native Configuration
- **Zero backend duplication:** Capacitor wraps `https://hinopt-gymorbit.vercel.app` directly (`server.url`), preserving Next.js SSR, per-request nonce CSP (`proxy.ts`), Supabase Auth, and server-side PDF receipts.
- **Offline fallback:** `mobile/www/offline.html` displayed when launching without connectivity.
- **Android hardening:** `android:allowBackup="false"`, `android:usesCleartextTraffic="false"`, `CAMERA` permission (optional hardware feature), `gymorbit://` deep link intent filter, `webContentsDebuggingEnabled: false`.
- **iOS hardening:** `NSCameraUsageDescription` for QR scanning, `gymorbit://` URL scheme, `UIBackgroundModes: remote-notification` readiness.
- **Signing credentials:** Never stored in Git. Supply release keystore via encrypted CI secrets before Play Store publication.

## 3. Risk Register (Phase 1 Audit)

| Severity | Finding | Status |
|---|---|---|
| **High** | Production CSP previously allowed `'unsafe-inline'` in `script-src` and `style-src` | **FIXED** (`1ee1a28`): per-request cryptographic nonces via `proxy.ts`; live verified |
| **Medium** | `META_VERIFY_TOKEN` comparison in `app/api/whatsapp/route.ts` used `!==` | **FIXED**: switched to `crypto.timingSafeEqual` |
| **Medium** | `qa-security-load.yml` SQL check constant-folded `(SELECT 1/0)` | **FIXED** (`1ee1a28`): replaced with `DO $$ ... RAISE EXCEPTION`; run `52900951899` passed |
| **Medium** | 7 transitive dev-only `npm audit` findings (`@opennextjs/cloudflare` / `wrangler`) | **Documented**: 0 critical, 0 runtime production deps; awaiting non-breaking upstream releases |
| **Low** | Android release signing & iOS Apple Developer provisioning require owner accounts | **Documented**: unsigned APK/AAB & simulator builds automated in CI |
| **Low** | Physical-device camera QR, PWA install, Web Push, and real Safari dialog check | **Pending manual device QA** |
