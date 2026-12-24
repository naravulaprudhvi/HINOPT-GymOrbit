# Known Issues & Limitations — Hinopt GymOrbit

## Open External Blockers (Not Code Defects)
1. **Hosted Supabase staging not provisioned:** SMTP invitations, password reset email delivery, and production Auth redirect URLs require a hosted Supabase project.
2. **Cloudflare Workers live deployment not executed:** Production deployment is awaiting explicit user approval and secret configuration.
3. **Physical-device Web Push unverified:** Android Chrome and installed iOS/iPadOS 16.4+ Home Screen PWA push delivery require an HTTPS staging URL and real devices. Local tests simulate push provider responses (`503` retry and `410` removal).
4. **Meta WhatsApp Cloud API live test pending:** Webhook signature validation, linking, menu routing, renewal RPC, and replay protection are tested using signed fictional fixtures. Live testing requires Meta developer app credentials and test recipient verification.
5. **Supabase Cron live execution unverified:** `scripts/cron.sql` has not been executed against a hosted project with Vault secrets.

## Minor Technical Limitations & Notes
1. **`next start` warning with `output: 'standalone'`:** `next.config.mjs` sets `output: 'standalone'` for OpenNext Cloudflare compatibility. Running `npm run start` prints a harmless warning; `node .next/standalone/server.js` or OpenNext works without that warning.
2. **OpenNext Windows warning:** OpenNext warns that building on Windows may behave differently from Linux; CI runs the Worker build on `ubuntu-latest` for clean Linux verification.
3. **Windows sandbox Playwright proxy & Docker pipe:** In restricted Windows environments where `http_proxy` is set, Playwright's `webServer` health check may receive `403` from the proxy for `localhost:3000` unless `NO_PROXY=localhost,127.0.0.1` and proxy variables are cleared. Also, `supabase test db` requires access to the Docker Engine named pipe.
4. **Trainer & Gym Accounts display raw `user_id` UUIDs:** Because `profiles` RLS restricts reads to `id = auth.uid()`, owners see Auth UUIDs when assigning trainers or toggling staff accounts. Intentional privacy tradeoff in V1.
5. **Static entrance QR:** A printed entrance QR code can be photographed. Gyms requiring stronger presence verification should enable `staff_checkin_only = true` in Gym settings.
6. **PDF receipt CPU usage on Workers Free:** On-demand `pdf-lib` + `@pdf-lib/fontkit` font subsetting should be benchmarked on Cloudflare Workers Free CPU limits in staging for multilingual receipts.
7. **Unverified pricing & quotas:** Free-tier limits for Supabase, Cloudflare Workers, GitHub Actions, and Meta WhatsApp Cloud API are subject to vendor changes and should be re-checked before launch.
8. **`messaging_consent`, `disconnect_whatsapp`, `correct_payment` rate limits:** These three RPCs bypass the 120/min `gym_command` audit-log counter (they remain protected by strict Auth/role/tenant checks and idempotency keys). Add Cloudflare WAF rate limiting in production.
