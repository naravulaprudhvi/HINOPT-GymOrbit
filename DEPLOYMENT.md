# Deployment and rollback

## Local development

Follow README.md. Use the tested Supabase CLI 3.8.0 and Node 24 toolchain. Start Docker before starting Supabase. The development bootstrap connects only to the loopback API. To apply pending migrations to the local stack run `npx supabase@3.8.0 migration up`. Use `supabase stop` to stop local services and retain their data. The fixture installer is intended for the two fictional tenants.

## Prepare staging

1. Create an independent Supabase project and configure the provider checklist in INTEGRATIONS.md. Review the migration SQL and take a backup of existing data.
2. Link the CLI to the intended staging ref with `npx supabase@3.8.0 link --project-ref YOUR_STAGING_REF`. Inspect `supabase migration list` and `supabase db push --dry-run`. Apply `supabase db push` only to the authorized target. Keep seed.sql and scripts/local.mjs confined to local development.
3. Create the initial platform operator through Supabase Auth and verify the email. In the SQL editor insert the verified account UUID into public.platform_admins(user_id). Create and verify the first gym owner's Auth account. Sign in as the operator, open Platform admin → Onboard gym and enter the owner UUID. Subsequent staff and member accounts are invited from Gym settings.
4. With production-intended public variables available to Next at build time, run `npm ci`, `npm run worker` and `npx wrangler deploy --dry-run`. Do a clean build for each target. NEXT_PUBLIC variables are compiled into JavaScript. Keep all server secrets outside source control. Node compatibility and the ASSETS binding are configured in wrangler.jsonc.
5. Preview using `npx wrangler dev --local`. Test /api/health, sign-in, member read isolation, payment verification, PDF and check-in. Configure runtime values with Cloudflare's secret UI or `npx wrangler secret put NAME` on the authorized Worker. Enable observability without logging request or response bodies. Configure Supabase Vault and Cron only after its callback works over HTTPS.
6. After explicit deployment authorization, run `npx wrangler deploy` for the reviewed build. Configure the custom domain, update allowed Auth redirects and Meta callback, then repeat the acceptance checks. Keep official messaging disabled until the operator and gym owners authorize costs. No automated workflow deploys the application.

## Recover or roll back

For application regressions, disable scheduled sends and roll back the Worker version using Cloudflare's deployment history or `wrangler rollback`. Confirm the previous code supports the current schema. For database changes, prefer a forward repair migration. If data recovery is required, restore the backup to a separate project first, reconcile post-backup payments and receipts and switch traffic only after approval. Confirm no scheduler processes the same queue from both environments.

The daily free CPU budget per request, request allowance and upload limits can affect QR/PDF or delivery workloads. The scheduler currently claims up to twelve jobs in one invocation. Measure realistic device counts and CPU usage in staging and tune scheduling before broad rollout. Keep secrets separate by environment. Review current plan limits before changing the service tier. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Supabase pricing](https://supabase.com/pricing)

