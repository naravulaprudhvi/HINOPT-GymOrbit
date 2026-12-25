# Configuration Checklist — Hinopt GymOrbit

Audit date: 2026-12-25  
Meta WhatsApp Cloud API is **explicitly deferred** (`NEXT_PUBLIC_MANUAL_WHATSAPP=true`, `WHATSAPP_ENABLED=false`, `WHATSAPP_OPERATOR_AUTHORIZED=false`). Its code is preserved for future activation.

## Core Environment Variables (11 Required / Feature-Flagged)

| Variable Name | Purpose | Local `.env.local` | Staging Bundle (`.local/staging-secrets.env`) | Where to Set in Staging/Prod | Public / Secret |
| --- | --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase API URL | Configured (local valid) | Placeholder (owner required) | Cloudflare **build** env | Public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | RLS-scoped public key | Configured | Placeholder (owner required) | Cloudflare **build** env | Public |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only admin key | Configured | Placeholder (owner required) | Cloudflare Worker **Secret** | **Secret** |
| `APP_ORIGIN` | HTTPS origin & redirects | Configured (local valid) | Placeholder (owner required) | Cloudflare Worker var/secret + Vault (`gymorbit_origin`) | Public/Config |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Web Push public key | Configured | **Generated (fresh staging key)** | Cloudflare **build** env | Public |
| `VAPID_PRIVATE_KEY` | Web Push signing key | Configured | **Generated (fresh staging key)** | Cloudflare Worker **Secret** | **Secret** |
| `VAPID_SUBJECT` | `mailto:` ops email | Configured (local) | `mailto:` placeholder (owner required) | Cloudflare Worker var/secret | Config |
| `CRON_SECRET` | Auth for `POST /api/jobs` | Configured (64 hex chars) | **Generated (fresh 64 hex chars)** | Cloudflare Worker **Secret** + Vault (`gymorbit_cron_secret`) | **Secret** |
| `NEXT_PUBLIC_MANUAL_WHATSAPP` | Free `wa.me` links | Configured (`true`) | Configured (`true`) | Cloudflare **build** env | Public |
| `WHATSAPP_ENABLED` | Meta webhook flag | Configured (`false`) | Configured (`false`) | Cloudflare Worker var | Config |
| `WHATSAPP_OPERATOR_AUTHORIZED` | Meta cost gate | Configured (`false`) | Configured (`false`) | Cloudflare Worker var | Config |

## Deferred Meta WhatsApp Cloud API Variables (Not Required Now)
`META_GRAPH_VERSION`, `META_PHONE_NUMBER_ID`, `META_ACCESS_TOKEN`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `NEXT_PUBLIC_WA_ASSISTANT_E164`. Keep unset while deferred.

## Optional Dev/CI Variable
`PLAYWRIGHT_CHANNEL` (defaults to `chrome`).

## Non-Env Configurations
- **Supabase Auth SMTP:** Configure in Supabase Dashboard → Authentication → Emails → SMTP Settings.
- **Supabase Auth:** Disable public signup; add `APP_ORIGIN` to Site URL & Redirect URLs.
- **Supabase Vault + Cron:** Create `gymorbit_origin` and `gymorbit_cron_secret`, then run `scripts/cron.sql`.
- **Cloudflare Auth:** Run `npx wrangler login` before deploying.
- **Encrypted backups:** Run `BACKUP_PASSPHRASE=... node scripts/backup.mjs encrypt <dump.sql> .local/backups`.
