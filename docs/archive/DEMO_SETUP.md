# Client Demonstration Setup — Hinopt GymOrbit

This guide prepares an isolated client demonstration using **real Supabase** (PostgreSQL, Auth, RLS, Storage) and **real Cloudflare Workers hosting**, with **only Meta WhatsApp Cloud API simulated**.

## Environment Flag Matrix (Demo Mode)
| Variable | Demo Value | Purpose |
| --- | --- | --- |
| `WHATSAPP_PROVIDER` | `mock` | Server-controlled switch enabling the interactive WhatsApp simulator |
| `WHATSAPP_ENABLED` | `false` | Keeps real Meta Cloud API webhook replies disabled |
| `WHATSAPP_OPERATOR_AUTHORIZED` | `false` | Hard gate preventing accidental billable Meta messages |
| `NEXT_PUBLIC_MANUAL_WHATSAPP` | `true` | Keeps manual `wa.me` deep links available |

*No `META_*` credentials are required in mock mode.*

## Local Demonstration Setup (Already Working)
```powershell
cd "C:\HINOPT GYMORBIT\Hinopt-GymOrbit"
npx supabase@3.8.0 start -x analytics,vector,imgproxy,edge-runtime,realtime,supavisor
npm run local
npm run dev -- -H 127.0.0.1
```
Open `http://localhost:3000`. Sign in with credentials from `.local/accounts.json`.

## Hosted Demonstration Setup (Supabase + Cloudflare Workers)
1. **Use an isolated Supabase demo project** (never run demos against a live customer database!).
2. Apply all 10 migrations (`supabase/migrations/202612240001_schema.sql` through `202612250002_whatsapp_simulator.sql`):
   ```sh
   npx supabase@3.8.0 login
   npx supabase@3.8.0 link --project-ref YOUR_DEMO_PROJECT_REF
   npx supabase@3.8.0 db push
   ```
3. Disable public sign-up in Supabase Auth, configure SMTP (optional for demo), and set Auth Site URL & Redirect URLs to your Cloudflare HTTPS URL.
4. Create your demo Platform Admin Auth user and insert their UUID into `public.platform_admins(user_id)`.
5. Sign in as Platform Admin → **Platform admin → Onboard gym** → select **Tenant mode: Demonstration (isolated)** (`is_demo = true`).
6. Deploy to Cloudflare Workers with `WHATSAPP_PROVIDER=mock`, `WHATSAPP_ENABLED=false`, `WHATSAPP_OPERATOR_AUTHORIZED=false`, `NEXT_PUBLIC_MANUAL_WHATSAPP=true` (see `DEPLOYMENT_GUIDE.md`).

> **Important safety invariant:** Payments and receipts inside an `is_demo = true` gym are automatically stamped `is_demo = true` by PostgreSQL triggers, cannot be reclassified to production (`P0001`), and display **DEMONSTRATION RECEIPT** banners on PDFs and UI views.
