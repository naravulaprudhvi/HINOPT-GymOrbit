# HINOPT GymOrbit — Hybrid Redesign v2 Module-by-Module Checklist

**Branch:** `redesign/hybrid-ui-v2` (NOT merged into `main` until visual approval)  
**Approved Logo:** Concept A — **Orbital Arc `G`** (`#0F5C47` deep emerald / `#5CE0B3` mint accent)

| Module | Branding / Tokens | Input Controls Upgraded | Responsive / Layout | Status |
|---|---|---|---|---|
| **Brand Assets & Icons** | Website `app/icon.svg`, `public/brand/*.svg`, `public/icon-192.png`, `public/icon-512.png`, all Android `mipmap-*` & `drawable*/splash.png`, iOS `AppIcon-512@2x.png` & `Splash.imageset/*.png`, 4 email templates, PDF receipt vector emblem | N/A | Verified crisp PNG rendering (`public/icon-192.png`) | **COMPLETED** |
| **Login & Recovery OTP** | Concept A SVG logo, emerald/teal tokens | `email`, `password` with **eye visibility toggle**, 6-digit `otp` (`inputMode="numeric"`, `pattern="[0-9]{6}"`, `one-time-code`) | Centered responsive card (Light & Dark) | **COMPLETED** |
| **Shell & Navigation** | Collapsible desktop sidebar (`PanelLeftClose`/`Open`) + mobile drawer backdrop & scroll lock | Accessible `aria-expanded`, `Escape` key, Android back-to-home | **5-tab Member Mobile Bottom Nav** (`Home`, `Workouts`, `Attend`, `Payments`, `More`) with safe-area padding | **COMPLETED** |
| **Owner & Staff Dashboards** | Logo-derived KPI cards & hero | Clear button hierarchy (`Member Attendance` secondary, `Add member` primary) | `DD-MM-YYYY` dates, renewal count badge | **COMPLETED** |
| **Trainer Dashboard & Members** | Emerald tokens | Searchable filter, `Reset filters`, `Member Attendance` shortcut | Desktop table ↔ **Mobile member cards** (`<=650px`) | **COMPLETED** |
| **Member Details & Renewal Queue** | Compact card grid + collapsible `<details>` | `tel`, `date`, trainer select, safe WhatsApp manual links | Categorized renewal queue (`Today`, `1–3d`, `4–7d`, `Expired`) | **COMPLETED** |
| **Attendance Desk** | Present (`P`, green) / Absent (`A`, red) / neutral blank | Search, date range, status filter, `Reset filters` | 12-hour `AM/PM` in/out times, session duration, personnel isolation preserved | **COMPLETED** |
| **Payments & Receipts** | Unified `Payments & Receipts` module | `₹` currency prefix (`inputMode="decimal"`), `textarea` correction reason | Tabs (`Payments` / `Receipts`), INR summary strip, PDF vector logo fallback, strict `no-store` | **COMPLETED** |
| **Membership Plans** | Active / Inactive sections | `₹` currency input, `textarea` description, accessible **`<Toggle>`** switch | Responsive card grid | **COMPLETED** |
| **Workout & Diet Plans** | Today indicator (`•`), day-card diet grid | Day selector, structured exercise inputs, private PDF upload | Current vs Previous plans separated | **COMPLETED** |
| **Notification Center** | Category badges + grouped broadcasts | Accessible **`<Toggle>`** switch, `time` picker, `textarea` announcement message | Broadcast count + `Delivered / Pending / Failed` summary | **COMPLETED** |
| **Profile & Gym Settings** | Structured cards / grouped sections | `tel` phone, `textarea` address, `color` picker, `timezone`, toggle | Clear separation of WhatsApp consent & account roles | **COMPLETED** |
| **Platform Admin Panel** | Operational summary metrics | Gym search, activity event-type filter | `DD-MM-YYYY, hh:mm AM/PM` timestamps, tenant isolation preserved | **COMPLETED** |
| **Android APK Preview Verification** | Signed with persistent keystore (`v1.6.0` / `versionCode 8`) | N/A | Dedicated preview-URL testing APK built with `GYMORBIT_SERVER_URL=<preview>` | **PENDING DEPLOY** |
| **Cross-browser (Firefox/WebKit) & Lighthouse** | — | — | Not yet run in this pass | **PENDING** |
