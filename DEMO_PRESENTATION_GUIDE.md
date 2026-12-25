# Client Demonstration Presentation Guide — Hinopt GymOrbit

Estimated walkthrough time: **10–12 minutes**. All core data is real Supabase; **only Meta WhatsApp messaging is simulated**.

## 1. Opening & Dashboard (2 min)
- Sign in as `owner1@example.test`.
- Highlight real-time **Studio overview** metrics: Active members, Check-ins today, Monthly revenue, Pending payments, Renewal queue, 7-day attendance bars, and upcoming renewal forecast.
- Toggle light/dark theme and mention multi-tenant SaaS branding.

## 2. Member Directory & Renewal Queue (2 min)
- Open **Renewal queue** → filter by `7`, `3`, `0` days or `expired`.
- Open **Mira Shah** → show membership status, readable trainer name, membership/attendance/payment history.
- Show both **Open WhatsApp ↗** (free manual `wa.me`) and **Send to simulator** (simulated reminder — never opens real WhatsApp).

## 3. Interactive WhatsApp Assistant Simulator (3 min)
- Open **WhatsApp demo** (`/?view=simulator`). Point out the **"WhatsApp Simulation — No Real Messages"** banner.
- Type `Hi` (or tap **Menu**) → show interactive quick-reply buttons.
- Tap **తెలుగు** (or type `సభ్యత్వం`) → show real membership lookup via Telugu command.
- Tap **Renew** → select a plan → **Submit Cash Request** → show the real **PENDING VERIFICATION** payment request card.
- Optional wow moment: check **Simulate delivery failure**, click **Send reminder**, show failed badge, then click **Retry** → delivered!
- Optionally show **Bulk send reminders** (note daily deduplication!).

## 4. Real Payment Verification & Demo PDF Receipt (2 min)
- Switch to **Payments** → locate the new pending request from the simulator → **Review payment** → verify & confirm.
- Switch back to **WhatsApp demo** → tap **Receipts** → download the **DEMONSTRATION RECEIPT** PDF directly from the chat card!
- Highlight that simulated messages never auto-confirm payments; only authorized staff verification extends memberships.

## 5. Mobile PWA, Digital Card & QR Attendance (2 min)
- Sign in as `member1@example.test` (ideally in 390×844 mobile view or phone).
- Show **Digital membership card** with QR, remaining days, and **Scan entrance QR**.
- Open **Training plans** (weekly workout & diet schedules), **WhatsApp demo** (scoped to the member's own chat only — cannot impersonate others!), and **Notifications** preferences.

## 6. Security Closing Point (1 min)
- Mention strict PostgreSQL RLS (verified across 2 isolated gyms), composite tenant foreign keys, independent staff payment verification, audit logs, and zero paid gateway lock-in.
