# Configuration Checklist — Hinopt GymOrbit

Audit date: 2026-12-25  
Demo mode: **Real Supabase + Real Cloudflare Workers + Simulated WhatsApp (`WHATSAPP_PROVIDER=mock`)**.

## Core Environment Variables
| Variable | Purpose | Local `.env.local` | Staging Bundle (`.local/staging-secrets.env`) | Where to Set in Cloudflare | Public / Secret |
| --- | --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase API URL | Configured (local `127.0.0.1:54321`) | Placeholder (owner remote URL) | Build env | Public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | RLS-scoped client key | Configured | Placeholder (owner remote key) | Build env | Public |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only admin key | Configured | Placeholder (owner remote key) | Worker **Secret** | **Secret** |
| `APP_ORIGIN` | HTTPS origin, Auth redirects, sameOrigin | Configured (`http://localhost:3000`) | Placeholder (owner HTTPS URL) | Worker var/secret + Vault (`gymorbit_origin`) | Config |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Web Push public key | Configured | **Generated (fresh staging key)** | Build env | Public |
| `VAPID_PRIVATE_KEY` | Web Push signing key | Configured | **Generated (fresh staging key)** | Worker **Secret** | **Secret** |
| `VAPID_SUBJECT` | `mailto:` ops email | Configured (local) | `mailto:` placeholder | Worker var/secret | Config |
| `CRON_SECRET` | Auth for `POST /api/jobs` | Configured (64 hex chars) | **Generated (fresh 64 hex chars)** | Worker **Secret** + Vault (`gymorbit_cron_secret`) | **Secret** |
| `WHATSAPP_PROVIDER` | Server-only provider switch (`mock` / `meta`) | Configured (`mock`) | Configured (`mock`) | Worker var | Config |
| `WHATSAPP_ENABLED` | Real Meta webhook gate | Configured (`false`) | Configured (`false`) | Worker var | Config |
| `WHATSAPP_OPERATOR_AUTHORIZED` | Real Meta cost gate | Configured (`false`) | Configured (`false`) | Worker var | Config |
| `NEXT_PUBLIC_MANUAL_WHATSAPP` | Manual `wa.me` links | Configured (`true`) | Configured (`true`) | Build env | Public |

## Optional / Deferred Meta Variables (Not Required in Demo Mode)
`META_GRAPH_VERSION`, `META_PHONE_NUMBER_ID`, `META_ACCESS_TOKEN`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `NEXT_PUBLIC_WA_ASSISTANT_E164`. Keep unset while `WHATSAPP_PROVIDER=mock`.

## Optional Override
- `ALLOW_NON_DEMO_SIMULATOR` (default unset/`false`): Keep unset so simulated messages/resets remain strictly restricted to `is_demo = true` gyms.
- `WHATSAPP_SIMULATOR_ENABLED`: Alternative server-side simulator flag if needed.
- `PLAYWRIGHT_CHANNEL`: Dev/CI browser override (defaults `chrome`).

## CLI Connections Verified on This Workstation (2026-12-25)
- **Supabase CLI:** Not logged in on this workstation (`supabase/.temp/project-ref` absent). Run `npx supabase@3.8.0 login` and `npx supabase@3.8.0 link --project-ref <REF>` to push migrations to your hosted demo project.
- **Cloudflare Wrangler CLI:** Not logged in on this workstation. Run `npx wrangler login` before deploying to Cloudflare Workers.
- **GitHub CLI (`gh`):** Authenticated & verified (`Verify GymOrbit` CI runs passing).
