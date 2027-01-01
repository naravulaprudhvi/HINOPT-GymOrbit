# HINOPT GymOrbit — Next-Generation Product Experience Report

**Date:** 31-12-2026  
**Branch:** `feat/gymorbit-premium-ui-v2` (NOT merged into `main`)  
**Selected Visual Direction:** **Concept C — Adaptive Hybrid** (Enterprise SaaS for Admin/Owner/Staff/Trainer + Mobile-First Fitness Performance for Members), preserving the approved **Concept A — Orbital Arc `G`** logo.

---

## 1. Visual Concept Comparison

| Concept | Strengths | Trade-offs | Decision |
|---|---|---|---|
| **A — Precision SaaS** | Compact tables, fast operational workflows | Less engaging for daily member workouts | Used for Admin/Owner/Staff/Trainer |
| **B — Fitness Performance** | Focused mobile workout cards, progress rings | Too sparse for multi-gym billing & tables | Used for Member experience |
| **C — Adaptive Hybrid** | Combines both using one shared token & component system | Requires role-aware navigation shell | **Selected** |

---

## 2. Design System Summary (`app/style.css` & `components/Common.tsx`)

- **Palette:** Deep Emerald (`#145344`), Lime highlight (`#B7F34A` used selectively on progress indicators), Light canvas (`#F5F7F6`), Light surface (`#FFFFFF`), Dark canvas (`#0B1210`), Dark surface (`#14201B`).
- **Typography & Formatting:** Inter/system sans-serif, `tabular-nums` for KPIs/INR/dates, **`DD-MM-YYYY`** dates, **12-hour `AM/PM`** times, **`₹` INR** currency.
- **Accessibility:** Zero UI emojis (verified via `\p{Extended_Pictographic}` scan), `prefers-reduced-motion` added globally, color + text badges (`P` / `A` / `Invalid timestamp` / `Missing checkout`), visible focus rings, accessible `<Toggle>` (`role="switch"`), password Show/Hide button, `inputMode="numeric"` OTP.
- **Brand Assets:** `app/icon.svg`, `public/brand/*.svg`, 31 supersampled PWA/Android/iOS PNG icons & splash screens, `#0F5C47` Android adaptive icon background, 4 email templates, vector PDF receipt emblem.

---

## 3. Confirmed Defects Resolved

1. **Android Adaptive Icon invisible (`#FFFFFF` on `#FFFFFF`)** → Updated `ic_launcher_background.xml` to `#0F5C47`.
2. **Remote `server.url` website wrapper** → Replaced with **shared React + Vite standalone bundle** (`mobile/vite.config.ts`, `mobile/src/main.tsx`, `mobile/src/next-image-shim.tsx`) bundling the exact full production `components/*`.
3. **Mobile-to-Backend CORS 403 blocker** → Added strict allowlist (`lib/cors.ts`: `https://localhost` & `capacitor://localhost` only, zero `*`, zero cookie credentials) + `OPTIONS` preflight in `proxy.ts` + `sameOrigin()` update in `lib/server.ts`.
4. **Attendance `0m` / checkout-before-check-in clamping** → Added `sessionMinutes()` in `lib/date.ts`; negative durations flagged `Invalid timestamp`, past dates without checkout flagged `Missing checkout`.
5. **Workout history weekday mismatch** → Added `formatWeekday()` in `lib/date.ts`; displays actual calendar weekday alongside `Plan template:` when different.
6. **Rest timer background drift** → Replaced `setTimeout` ticking with timestamp-based countdown (`timerEndAt - Date.now()`) + reusable SVG `ProgressRing` (`+15s`, `Pause/Resume`, `Reset`, `Skip`).
7. **Admin `Suspend` button wrap** → Added `white-space: nowrap; flex-shrink: 0` on action buttons + `Suspended gyms` metric.
8. **Payment transaction references** → Truncated long references with one-tap `Copy` button.

---

## 4. User Journey Interaction Improvements

| Journey | Before | After |
|---|---|---|
| Mobile Member navigating to Workouts/Attendance/Payments | Open drawer → scroll → tap | **1 tap** on 5-tab bottom navigation bar |
| Staff/Trainer opening Member Attendance from home | Open sidebar/drawer → find Attendance | **1 tap** via home header `Member Attendance` shortcut |
| Owner returning from subpage to Overview on Android | Multi-tap WebView history | **1 back press** via `window.__gymorbitGoHome()` |
| Owner switching between Payments & Receipts | Separate nav destinations | **1 tab click** inside unified `Payments & Receipts` |
| Checking invalid/missing attendance records | Manual timestamp comparison | Flagged inline with `Invalid timestamp` / `Missing checkout` badges |

---

## 5. Verification Status (Honest Separation)

| Check | Status | Evidence |
|---|---|---|
| Local `npm run lint`, `typecheck`, Vitest unit tests | **PASS** | `23/23` unit tests (`cors`, `domain`, `email-onesignal`) |
| Local `npm run build` & Vite `mobile/build:web` | **PASS** | Next.js 10 routes; Vite 2,483 modules → `mobile/www/` |
| Signed Android **`v2.1.0` (`versionCode 10`)** APK/AAB | **SUCCESS** | Run [`52961582436`](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/52961582436); ZIP verified (zero `server.url`, full React chunks bundled) |
| **`Verify GymOrbit` CI** (`8cd9511`) | **IN PROGRESS** | Run `52962647283` |
| **Backend CORS deploy (`8cd9511`)** | **PENDING MERGE** | Must deploy to `hinopt-gymorbit.vercel.app` before mobile API writes succeed on hardware |
| **iOS Xcode build on `feat/gymorbit-premium-ui-v2`** | **PENDING** | Re-run after `142cd53` root-dep fix |
| **Physical-device tests** (adaptive icon, QR camera, PDF share, OneSignal push, back button, offline launch) | **PENDING HARDWARE** | Not claimed as passed |
| **Firefox / WebKit / Lighthouse** | **PENDING** | Not re-run in this pass (Docker stopped locally) |
