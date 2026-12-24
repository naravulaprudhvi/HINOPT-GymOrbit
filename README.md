# Hinopt GymOrbit

Manage. Engage. Grow.

GymOrbit gives a gym’s front desk one place to follow up on expiring memberships, verify payments, issue receipts and record attendance. Owners, reception staff, trainers and members share one Next.js application and one Supabase database. The installable member portal and the official WhatsApp assistant use the same membership ledger.

## Run locally

Use Node 24, npm, Git and Docker Desktop with Linux containers. Run these commands from this repository.

```sh
npm ci
npx supabase@3.8.0 start -x analytics,vector,imgproxy,edge-runtime,realtime,supavisor
npm run local
npm run dev -- -H 127.0.0.1
```

Open [the local workspace](http://localhost:3000). Read the generated password for `owner1@example.test` in `.local/accounts.json`. The file also contains staff, trainer, member and platform administrator sign-ins for the two fictional gyms. The `1` accounts belong to Orbit Athletic Club and the `2` accounts belong to Fieldhouse Studio. Member accounts are assigned to Mira Shah. Local email invitations and recovery links arrive in [Mailpit](http://127.0.0.1:54324).

The bootstrap generates local VAPID and scheduler keys, writes the local connection settings to `.env.local`, and provisions fictional accounts. It requires the two seeded gyms. Keep both generated files private. The official messaging adapter starts disabled.

## Try the renewal workflow

1. Sign in as the first owner or receptionist. Open **Renewal queue** and select a member. Open WhatsApp to prepare a follow-up and acknowledge sending only after pressing Send in WhatsApp.
2. Choose **Record payment**. Select the plan and cash or UPI. A UPI request requires a reference. Staff must check the gym’s bank record before approving it.
3. Open **Payments**, review the pending item and confirm receipt of funds. The new membership term, receipt and notification job commit together. Download the PDF from **Receipts**.
4. Sign in as the corresponding member to view the card, scan the entrance QR and see receipts, payment history and schedules. A gym can require staff confirmation for attendance.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npx supabase@3.8.0 test db
npm run build
npm run e2e
npm run worker
npx wrangler deploy --dry-run
```

Vitest integration tests and Playwright require the seeded local stack. Install Chrome or run `npx playwright install chrome`. The browser suite starts Next on port 3000. Run tests in a dedicated local workspace. The push integration test processes the local queue with simulated provider responses.

## Repository guide

| File | Purpose |
| --- | --- |
| [Architecture](ARCHITECTURE.md) | Request paths, trust boundaries and transaction design |
| [Database schema](DATABASE_SCHEMA.md) | Tables, access policies and term calculations |
| [API documentation](API_DOCUMENTATION.md) | Request formats, scopes and errors |
| [Security](SECURITY.md) | Access, retention, deletion, backup and restoration |
| [Integrations](INTEGRATIONS.md) | External configuration checklist and cost gates |
| [Deployment](DEPLOYMENT.md) | Workers build, preview, release and rollback |
| [Test report](TEST_REPORT.md) | Executed checks and pending live verification |
| [Progress](PROGRESS.md) | Implementation status by phase |

