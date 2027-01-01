# Deployment Guide — Hinopt GymOrbit

This guide follows the repository's existing architecture: **Next.js 16 (App Router) + OpenNext on Cloudflare Workers + Supabase (PostgreSQL, Auth, Storage, Cron)**.

## 1. Local Development Execution
Prerequisites: Node 24, npm, Git, Docker Desktop (Linux containers).

```powershell
cd "C:\HINOPT GYMORBIT\Hinopt-GymOrbit"
npm ci
npx supabase@3.8.0 start -x analytics,vector,imgproxy,edge-runtime,realtime,supavisor
npm run local
npm run dev -- -H 127.0.0.1
```
- Open `http://localhost:3000`.
- Generated fictional credentials are in `.local/accounts.json` (`owner1@example.test`, `staff1@example.test`, `trainer1@example.test`, `member1@example.test`, `admin1@example.test`, and `2` equivalents for Fieldhouse Studio).
- Local invite/reset emails appear in Mailpit at `http://127.0.0.1:54324`.

## 2. Supabase Production / Staging Setup
1. Create an isolated Supabase project (do **not** run `seed.sql` or `scripts/local.mjs` against staging/prod).
2. In **Authentication → Sign In / Providers**: enable Email, **disable public sign-ups**.
3. In **Authentication → URL Configuration**: set Site URL and Redirect URLs to your final `APP_ORIGIN` (HTTPS).
4. Configure custom SMTP so invitations and password resets deliver reliably.
5. Apply version-controlled migrations:
   ```sh
   npx supabase@3.8.0 link --project-ref YOUR_PROJECT_REF
   npx supabase@3.8.0 migration list
   npx supabase@3.8.0 db push --dry-run
   npx supabase@3.8.0 db push
   ```
6. Verify Storage bucket `gym-private` exists with `public = false`, 5 MiB limit, and MIME types `image/png`, `image/jpeg`, `application/pdf`.
7. Create the first platform admin Auth user, verify their email, then run in Supabase SQL Editor:
   ```sql
   insert into public.platform_admins(user_id) values ('YOUR_VERIFIED_ADMIN_UUID');
   ```
8. Create the first gym owner Auth user, verify their email, sign into the app as platform admin, and use **Platform admin → Onboard gym**.

## 3. Cloudflare Workers / OpenNext Build & Deploy
1. Provide **public** variables at build time (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `NEXT_PUBLIC_MANUAL_WHATSAPP`, `NEXT_PUBLIC_WA_ASSISTANT_E164`).
2. Build and dry-run:
   ```sh
   npm ci
   npm run fonts
   npm run worker
   npx wrangler deploy --dry-run --outdir .local/dry-run
   ```
3. Store **private** secrets on Cloudflare (do not put in `wrangler.jsonc`):
   ```sh
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   npx wrangler secret put VAPID_PRIVATE_KEY
   npx wrangler secret put VAPID_SUBJECT
   npx wrangler secret put CRON_SECRET
   npx wrangler secret put APP_ORIGIN
   # Only when Meta WhatsApp Cloud API is authorized:
   npx wrangler secret put META_ACCESS_TOKEN
   npx wrangler secret put META_APP_SECRET
   npx wrangler secret put META_VERIFY_TOKEN
   ```
   Also configure non-secret runtime vars (`WHATSAPP_ENABLED`, `WHATSAPP_OPERATOR_AUTHORIZED`, `META_GRAPH_VERSION`, `META_PHONE_NUMBER_ID`) in the Cloudflare Worker dashboard.
4. Preview locally if desired: `npx wrangler dev --local`.
5. **Only after explicit production approval**, deploy:
   ```sh
   npx wrangler deploy
   ```
6. Attach your custom domain with HTTPS enforced, then verify `GET https://<domain>/api/health` returns `{"service":"hinopt-gymorbit","status":"ok"}`.

## 4. Scheduled Reminders (Supabase Cron)
1. In Supabase **Vault**, create two secrets:
   - `gymorbit_origin` = exact HTTPS `APP_ORIGIN` (no trailing slash)
   - `gymorbit_cron_secret` = exact same value as Worker `CRON_SECRET`
2. Run `scripts/cron.sql` in the target project's SQL Editor.
3. Verify runs in `cron.job_run_details` and `net._http_response` (HTTP 200 every 5 minutes).

## 5. Meta WhatsApp Cloud API Webhook (Optional / Feature-Flagged)
1. Keep `WHATSAPP_ENABLED=false` and `WHATSAPP_OPERATOR_AUTHORIZED=false` until approved.
2. Register `https://<domain>/api/whatsapp` with your `META_VERIFY_TOKEN` and subscribe to `messages`.
3. Enable `WHATSAPP_OPERATOR_AUTHORIZED=true` and `WHATSAPP_ENABLED=true`, then have each gym owner opt in inside **Gym settings**.

## 6. CI/CD Verification
- `.github/workflows/ci.yml` runs on `push` and `pull_request` using an ephemeral local Supabase stack (`supabase start`, `npm run local`, `supabase test db`, `lint`, `typecheck`, `npm test`, `npm run worker`, `npm run e2e`, `wrangler deploy --dry-run`).
- It does **not** deploy automatically to production.

## 7. Rollback, Backup & Recovery
- **Application rollback:** Disable Cron, then run `npx wrangler rollback` or promote the prior version in Cloudflare Workers deployments.
- **Database changes:** Prefer forward repair migrations. Never run destructive rollbacks on live payment/receipt ledgers.
- **Backups:** Schedule encrypted `supabase db dump` (roles, schema, data) encrypted via `BACKUP_PASSPHRASE="..." node scripts/backup.mjs encrypt <dump.sql> .local/backups` (produces AES-256-GCM `.enc` + `.sha256` checksum; verify with `verify` / restore with `decrypt`), plus separate backup of `gym-private` storage objects preserving folder paths (`gym_id/member_id/file`).
- **Restore drill:** Restore into an isolated project, verify row counts/receipt totals/RLS isolation, keep Cron & outbound messaging disabled until reconciliation completes.

## 8. Estimated Recurring Service Costs (Unverified — check current vendor pricing)
- **Supabase Free Tier:** \$0/mo (currently up to 2 active projects, 500 MB DB; check current quotas/inactivity pauses at https://supabase.com/pricing).
- **Cloudflare Workers Free Tier:** \$0/mo within free request/CPU limits (verify PDF/push CPU usage in staging at https://developers.cloudflare.com/workers/platform/limits/).
- **Web Push (VAPID):** \$0/mo (direct browser push).
- **Manual WhatsApp (`wa.me`):** \$0/mo.
- **Meta WhatsApp Cloud API:** Usage-based per Meta conversation/message pricing outside free test tier (check https://business.whatsapp.com/products/platform-pricing). Disabled by default.
- **Custom Domain (if not already owned):** Varies by registrar (~USD 10–15/yr, unverified).
