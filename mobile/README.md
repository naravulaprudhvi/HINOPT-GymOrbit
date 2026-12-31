# HINOPT GymOrbit — Mobile Apps (Android & iOS)

Self-contained **Capacitor 7** workspace wrapping the authoritative Next.js + Supabase backend (`https://hinopt-gymorbit.vercel.app`) without breaking SSR, per-request nonce CSP, API routes, or PDF receipts, and without bloating the root website `package.json`.

## Architecture
- **Shared Backend & UI:** Reuses 100% of the live web application, RBAC, RLS, multi-tenant isolation, QR attendance, workouts, payments, and WhatsApp simulator.
- **Offline Fallback:** Bundled `www/offline.html` is displayed when launching without internet access.
- **Deep Links:** Custom URL scheme `gymorbit://` registered in both Android and iOS manifests.
- **Camera Permissions:** Declared for QR attendance scanning (`CAMERA` on Android, `NSCameraUsageDescription` on iOS).
- **Security:** `allowMixedContent: false`, `webContentsDebuggingEnabled: false`, HTTPS-only navigation whitelist (`hinopt-gymorbit.vercel.app`, `*.supabase.co`, `wa.me`), no signing keys committed.

## Build Commands

### Android (APK & AAB)
Built automatically in GitHub Actions (`.github/workflows/mobile-android.yml`) on `mobile/**` changes or manual `workflow_dispatch`. Download:
- `gymorbit-android-debug-apk` (`app-debug.apk`) — installable on Android test devices.
- `gymorbit-android-release-aab` (`app-release.aab`) — unsigned Play Store bundle (sign with your private upload keystore outside Git before publishing).

Local build (requires Android Studio / Android SDK + JDK 21):
```bash
cd mobile
npm ci
npx cap sync android
cd android
./gradlew assembleDebug bundleRelease
```

### iOS (Xcode / TestFlight)
Verified via GitHub Actions on `macos-latest` (`.github/workflows/mobile-ios.yml`, manual `workflow_dispatch`). Local archive/signing requires **macOS + Xcode + Apple Developer account**:
```bash
cd mobile
npm ci
npx cap sync ios
npx cap open ios
```
Configure your Team ID, provisioning profile, and Push Notifications capability (APNs) inside Xcode before uploading to TestFlight / App Store Connect.

## Environment Overrides
Set `GYMORBIT_SERVER_URL` when syncing to point a staging build at a preview deployment (never commit production credentials).
