# Hinopt GymOrbit

**Manage. Engage. Grow.**

Hinopt GymOrbit is a multi-tenant gym management, membership renewal, attendance, and workout scheduling SaaS built to help gyms replace paper registers, prevent missed renewals, verify cash/UPI payments, issue multilingual PDF receipts, and engage members through one unified platform.

- **Live Client Demo (Vercel):** [https://hinopt-gymorbit.vercel.app/](https://hinopt-gymorbit.vercel.app/)
- **Repository:** [https://github.com/naravulaprudhvi/HINOPT-GymOrbit](https://github.com/naravulaprudhvi/HINOPT-GymOrbit)
- **Hosted Backend:** Supabase PostgreSQL, Auth, Storage, and Row-Level Security (RLS)
- **WhatsApp Mode:** Simulated Mock Provider (`WHATSAPP_PROVIDER=mock`, zero real Meta API calls)

---

## Three Connected Platforms

All three platforms share one Next.js codebase, one Supabase PostgreSQL database, one authentication system, and strict multi-tenant RLS isolation.

1. **Responsive Web Application** — Dashboards for Platform Super Admin, Gym Owner, Reception Staff, Trainer, and Member.
2. **Installable Mobile PWA** — Mobile-first member portal for Android and compatible iOS devices (no Play Store required in V1) with digital membership QR card, attendance calendar, workout checklist, rest timer, receipts, and Web Push support.
3. **WhatsApp Business Assistant** —
   - **Active in Demo:** Interactive **WhatsApp Simulator** (`MockWhatsAppProvider`) connected to real Supabase demo records, supporting English + Telugu/transliterated command aliases, renewal requests, receipt cards, delivery failure/retry simulation, and daily deduplicated reminders.
   - **Always Available (Free):** Manual `wa.me` deep-link reminders with URL-encoded messages and separate link-open vs. send-confirmation tracking.
   - **Preserved for Future Activation:** Official Meta WhatsApp Cloud API adapter (`MetaWhatsAppProvider`), webhook HMAC verification, and replay protection — safely disabled by default (`WHATSAPP_ENABLED=false`).

---

## Key Features

### Multi-Tenant SaaS & Security
- `gym_id` on every tenant-owned table with tenant-scoped composite foreign keys and uniqueness constraints.
- Strict PostgreSQL Row-Level Security (RLS) and `security definer` RPCs (`attendance_action`, `workout_command`, `gym_command`) that validate `auth.uid()` and fail closed when roles or assignments are missing.
- Demo tenant isolation (`is_demo = true` on gyms, payments, and receipts); PostgreSQL triggers auto-stamp demo payments/receipts and prevent reclassification as production.
- Production Content Security Policy (CSP) strictly excludes `'unsafe-eval'` while allowing `'unsafe-eval'` only when `NODE_ENV === 'development'`.

### Role-Based Access Matrix

| Role | Capabilities |
| --- | --- |
| **Platform Super Admin** | Onboard production or isolated demo gyms (`is_demo`), manage tenant activation/suspension and SaaS subscriptions. |
| **Gym Owner** | Gym branding/UPI/timezone settings, staff & trainer management, plans, member CRUD, payment verification & audited corrections, reports, CSV export, all 3 attendance categories (`Members`, `Staff`, `Trainers`) + correction audit trail, trainer reassignment, WhatsApp simulator. |
| **Reception Staff** | Register/edit members, record cash & UPI payments, verify authorized payments, generate PDF receipts, send `wa.me` or simulated reminders, scan member QR, manage member attendance, self check-in/out (**cannot** view other staff or trainer attendance). |
| **Trainer** | View assigned members, create reusable workout templates & structured 7-day workout plans, assign diet schedules with private PDF attachments, review workout completion & record feedback, self check-in/out (**cannot** view staff or other trainers' attendance, or modify payments/receipts). |
| **Member** | Digital membership card & QR, QR entrance check-in/out, monthly attendance calendar & history, payment & receipt history (private PDF download), renewal requests, interactive workout checklist with sets/reps/weight, partial save & resume, built-in rest timer, diet schedule, notification preferences, and WhatsApp simulator. |

### Core Modules
- **Dashboard & Renewal Queue:** Real database aggregates (`gym_summary`), active/expiring (7d, 3d, today)/expired/frozen counts, monthly confirmed revenue, upcoming renewal forecast, and 7-day attendance trend.
- **Payments & Multilingual PDF Receipts:** Cash and direct UPI (no mandatory paid gateway), independent staff verification before activation, idempotent request keys, early renewal extension from existing expiry boundary, historical price snapshots, immutable `payment_corrections`, and on-demand `pdf-lib` receipts (with Noto Sans, Devanagari, and Telugu fonts) marked **DEMONSTRATION RECEIPT** for demo tenants.
- **Multi-Category Attendance (`202612250003_attendance_and_workouts.sql`):** Separate `member`, `staff`, and `trainer` categories, server-generated timestamps in gym timezone (default `Asia/Kolkata`), duplicate check-in prevention, check-out tracking, and owner-only audited corrections (`attendance_corrections`).
- **Structured Workout Scheduling:** 7 starter templates (`lib/workout-templates.ts`), custom gym templates, 7-day schedules (`strength`, `cardio`, `mobility`, `recovery`, rest days, warm-up/cool-down, notes), plan archiving, owner trainer reassignment, member session logs (`workout_logs`), partial save & resume, and trainer feedback.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Framework & UI | Next.js `16.5.3`, React `19.3.1`, TypeScript `5.9.3` (strict), Tailwind CSS `4.3.5`, `lucide-react` |
| Backend & Database | Supabase PostgreSQL, Supabase Auth, Supabase Storage (`gym-private`), RLS, Supabase Cron |
| Validation & Docs | Zod `4.6.7`, `pdf-lib` `1.17.1`, `@pdf-lib/fontkit`, `qrcode`, `html5-qrcode`, `web-push` |
| Testing | Vitest `5.1.2`, Playwright `1.66.1` + `@axe-core/playwright`, pgTAP (`supabase test db`) |
| Hosting | Vercel (active demo deployment) & Cloudflare Workers compatibility (`@opennextjs/cloudflare` `1.21.2`, `wrangler` `4.172.1`) |

---

## Local Development

### Prerequisites
- **Node.js 24** and `npm`
- **Git**
- **Docker Desktop** (Linux containers)

### Quick Start

```sh
git clone https://github.com/naravulaprudhvi/HINOPT-GymOrbit.git
cd HINOPT-GymOrbit
npm ci
npx supabase@3.8.0 start -x analytics,vector,imgproxy,edge-runtime,realtime,supavisor
npm run local
npm run dev -- -H 127.0.0.1
```

- **Local app:** `http://localhost:3000`
- **Local email inbox (Mailpit):** `http://127.0.0.1:54324`
- **Local demo credentials:** Read `.local/accounts.json` (gitignored — never commit). The `1` accounts belong to **Orbit Athletic Club** and the `2` accounts belong to **Fieldhouse Studio**.

`npm run local` bootstraps `.env.local` (generating local VAPID keys, `CRON_SECRET`, and keeping WhatsApp in mock mode), links local Auth identities to `supabase/seed.sql`, and prints no secrets.

---

## Environment Configuration

Copy [.env.example](.env.example) for local or staging setups (never commit real secrets):

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL (`http://127.0.0.1:54321` locally) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Supabase anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | Server-only privileged key (invitations, cron, simulator persistence) |
| `APP_ORIGIN` | Config | Allowed origin for mutation CSRF/origin checks |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Public / Secret | Standard Web Push VAPID keys |
| `CRON_SECRET` | Secret | Bearer secret for `POST /api/jobs` |
| `WHATSAPP_PROVIDER` | Server | `mock` (demo simulator) or `meta` (future live API) |
| `WHATSAPP_ENABLED` | Server | Keep `false` until Meta Cloud API is approved |
| `WHATSAPP_OPERATOR_AUTHORIZED` | Server | Keep `false` until Meta account authorization is complete |
| `NEXT_PUBLIC_MANUAL_WHATSAPP` | Public | Enables free manual `wa.me` deep links (`true`) |
| `META_*` | Secret | Optional; not required while `WHATSAPP_PROVIDER=mock` |

---

## Testing & Verification

Run the full verification suite against an **isolated local Supabase instance** (never a production database):

```sh
npm run lint
npm run typecheck
npm test
npx supabase@3.8.0 test db --local
npm run build
npm run e2e
npm run worker
npx wrangler deploy --dry-run --outdir .local/dry-run
npm audit --audit-level=moderate
```

### Latest Verified Results (`main` @ `67afeec`)
- **GitHub Actions CI (`Verify GymOrbit`):** [Run 51769732464](https://github.com/naravulaprudhvi/HINOPT-GymOrbit/actions/runs/51769732464) — **SUCCESS (`8m50s`)**
- **Database migrations:** 11 migrations (`202612240001_schema.sql` → `202612250003_attendance_and_workouts.sql`) verified locally from scratch and applied 1:1 on hosted Supabase (`nikvnbzekwhcqgoshudo`).
- **pgTAP (`supabase/tests/isolation.sql`):** **37/37 PASS**
- **Vitest (`domain`, `services`, `simulator`, `attendance-workouts`):** **4/4 files, 19/19 PASS**
- **Playwright E2E (`renewal`, `workflows`, `workspace`, `simulator`):** **9/9 PASS**
- **ESLint, TypeScript strict, Next.js build, OpenNext Worker build & Wrangler dry-run:** **PASS**
- **Dependency audit:** **0 vulnerabilities**
- **Live Vercel Production smoke checks:** `/` `200`, `/api/health` `200`, unauthenticated `/api/command` `401`, disabled `/api/whatsapp` `403`, `worker-src 'self' blob:`, and `script-src` strictly excludes `'unsafe-eval'`.

---

## Deployment

- **Vercel (Active Demo):** Auto-deploys from `main` to `https://hinopt-gymorbit.vercel.app/`. Configure environment variables in Vercel Project Settings (**Production** & **Preview**). Never expose `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY`, or `CRON_SECRET` to the client.
- **Database Migrations:** Always inspect and back up the target database before applying migrations (`npx supabase@3.8.0 migration list --linked`, `db dump`, `db push --linked --dry-run`). Never run `db reset` or local seed scripts against a hosted database.
- **Cloudflare Workers (Optional):** `npm run worker` and `npx wrangler deploy` are supported and verified by CI dry-run; see [DEPLOYMENT.md](DEPLOYMENT.md) and [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).

---

## Client Demo Accounts (Hosted)

Hosted demo credentials for the two isolated `is_demo = true` gyms (**Orbit Athletic Club** and **Fieldhouse Studio**) are stored strictly **outside Git** in `.local/hosted-demo-accounts.json`. Do not commit or share passwords in public channels.

---

## Documentation Index

| Document | Purpose |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Request paths, trust boundaries, and transaction design |
| [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) | Tables, RLS policies, RPCs, and membership date rules |
| [API_DOCUMENTATION.md](API_DOCUMENTATION.md) | HTTP endpoints, command actions, scopes, and status codes |
| [SECURITY.md](SECURITY.md) / [SECURITY_AUDIT.md](SECURITY_AUDIT.md) | Access controls, privacy, backups, and security review |
| [WHATSAPP_SIMULATOR.md](WHATSAPP_SIMULATOR.md) | Mock provider architecture and 17 assistant workflows |
| [META_PRODUCTION_ACTIVATION.md](META_PRODUCTION_ACTIVATION.md) | Future checklist to enable official Meta Cloud API |
| [DEMO_SETUP.md](DEMO_SETUP.md) / [DEMO_PRESENTATION_GUIDE.md](DEMO_PRESENTATION_GUIDE.md) | Demo environment setup and walkthrough guide |
| [CONFIGURATION_CHECKLIST.md](CONFIGURATION_CHECKLIST.md) | Environment variable matrix and external service status |
| [TEST_REPORT.md](TEST_REPORT.md) | Executed local, CI, and hosted verification records |
| [PROJECT_COMPLETION_STATUS.md](PROJECT_COMPLETION_STATUS.md) | Module status and completion summary |
| [KNOWN_ISSUES.md](KNOWN_ISSUES.md) | Remaining external checks and known limitations |
| [HANDOVER.md](HANDOVER.md) | Operational handover and rollback notes |
| [DEPLOYMENT.md](DEPLOYMENT.md) / [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) | Deployment, preview, release, and rollback procedures |
