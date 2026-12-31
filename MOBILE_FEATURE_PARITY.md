# HINOPT GymOrbit — Web vs Standalone Mobile Feature-Parity Audit

**Date:** 31-12-2026  
**Branch:** `feat/gymorbit-premium-ui-v2`  
**Honest Purpose:** Distinguish what is **genuinely implemented** in the bundled standalone mobile frontend (`mobile/www/app.js`) vs what still exists **only in the full Next.js web app**. Do **not** merge standalone mobile as a full replacement until critical parity gaps are closed.

| Workflow / Feature | Web App (`components/*`) | Standalone Mobile (`mobile/www/app.js`) | Gap / Notes |
|---|---|---|---|
| **Bundled offline launch & Login** | PWA offline fallback | **Full** (bundled `index.html`, `app.js`, `styles.css`, zero `server.url`) | Complete |
| **Password show/hide + 6-digit OTP recovery** | **Full** | **Full** (uses `/api/auth/recovery-verify`) | Complete |
| **Role detection (all 5 roles)** | **Full** | **Full** (Admin, Owner, Staff, Trainer, Member) | Complete |
| **Owner/Staff KPI overview** | **Full** | **Partial** (4 KPIs + quick actions; no 7-day chart yet) | Add 7-day attendance bar chart |
| **Member directory & details** | **Full** (search, filter, pagination, add/edit, freeze, deactivate, photo upload) | **Read-only list** | Missing create/edit/freeze/deactivate/photo upload |
| **Renewal queue & WhatsApp `wa.me`** | **Full** (categorized Today/3d/7d/Expired, reminder logs, simulator) | **Filtered list missing actions** | Add categorized queue + `wa.me` follow-up actions |
| **Attendance & QR scanning** | **Full** (camera QR, entrance QR, check-in/out, invalid/missing checkout flags, streak, avg duration, owner record/correct, CSV) | **Partial** (Member quick check-in + Present/Absent calendar + recent list) | Missing camera QR scanner, checkout button, personnel tabs, owner record/correct |
| **Payments & Receipts** | **Full** (search RPC, record, verify, reject, correct, copy-ref, PDF download/print/share) | **Partial** (list + PDF native download/open via `GymOrbitNative`) | Missing record payment, verify/reject, correct, share link |
| **Membership plans** | **Full** (create/edit/active toggle) | **Not yet ported** | Needs plan view/create/edit |
| **Workout tracking & rest timer** | **Full** (templates, editor, assign, interactive checklist, accurate timestamp rest timer + `+15s`/`Skip`, progress ring, feedback) | **Read-only plan list** | Missing interactive exercise check-off, rest timer, trainer builder |
| **Diet plans & PDF attachments** | **Full** (day grid, upload/download PDF) | **Read-only title list** | Missing meal cards & PDF download |
| **Notifications & broadcast grouping** | **Full** (category filter, grouped broadcasts, OneSignal/Web Push/native reminder) | **Partial** (recent list + native 07:00 AM daily reminder button) | Missing OneSignal JS binding, broadcast send, custom reminder time |
| **Gym settings & accounts** | **Full** (branding, UPI, timezone, attendance mode, WhatsApp consent, invite/assign/disable) | **Not yet ported** | Needs owner settings & invite flow |
| **Platform Admin** | **Full** (gyms, suspended/demo counts, suspend/activate, onboard, subscriptions, filtered audit logs) | **Read-only gym list** | Missing onboard, suspend/activate, subscriptions, audit log |

## Recommendation
- Use **`feat/standalone-mobile-app` (`v2.0.0`)** for **physical-device testing** of the bundled offline startup, fixed `#0F5C47` adaptive icon, auth/OTP, native PDF bridge, and local reminder.
- Complete the remaining write workflows in `mobile/www/` (or migrate `mobile/` to a shared Vite + React workspace reusing the Next.js UI components against `API_BASE`) before replacing the full web app experience.
