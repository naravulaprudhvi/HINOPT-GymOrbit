# Security Audit — Hinopt GymOrbit

Audit date: 2026-12-25

## 1. Controls Verified & Hardened

| Domain | Control | Status |
| --- | --- | --- |
| Multi-tenant DB Isolation | `gym_id` + composite FKs + RLS + `revoke all` on all 22 tables + `security_invoker=true` views | **PASS** (pgTAP 28/28) |
| Staff Directory Privacy | `public.gym_staff_directory(g)` returns name+email to `owner`, active trainer names only (`email=null`) to `staff`, 0 rows to others | **PASS** (pgTAP 28/28) |
| Rate Limiting (SEC-01) | **RESOLVED:** 120 actions/min/actor DB limit now enforced on `gym_command`, `correct_payment`, `messaging_consent`, and `disconnect_whatsapp` | **PASS** |
| Content Security Policy (SEC-03) | **RESOLVED:** Full CSP added in `next.config.mjs` (`default-src`, `script-src`, `style-src`, `img-src`, `font-src`, `connect-src`, `media-src`, `worker-src`, `manifest-src`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`) | **PASS** (0 CSP errors in Playwright) |
| Financial Integrity | Row locks (`FOR UPDATE`), independent verification flag, idempotent `request_key`, unique UPI reference, immutable `payment_corrections`, safe rejection blocking re-confirmation | **PASS** (Vitest + pgTAP + E2E) |
| Private Storage & Receipts | Private `gym-private` bucket; tenant/member folder RLS verified for PDF receipts, diet PDF attachments, and profile photos; foreign/trainer access denied | **PASS** (Vitest + pgTAP) |
| Invite Recovery (SEC-02) | **IMPROVED:** `/api/invite` returns `{ userId, retryable: true }` on partial failure so owners can immediately retry role assignment without leaving untracked accounts | **PASS** |
| Encrypted Backups | `scripts/backup.mjs` provides AES-256-GCM encryption (`scryptSync` key derivation + auth tag + SHA-256 checksum) | **PASS** (roundtrip verified) |
| Webhook Security | Raw-body HMAC-SHA256 (`timingSafeEqual`), replay lease (`claim_webhook`), 23h window, 1-time 5-min `LINK` challenge; Meta disabled by default | **PASS** (Vitest) |
| Service-Role Isolation | `privileged()` confined to `/api/invite`, `/api/jobs`, `/api/whatsapp`; zero client imports | **PASS** |
| Secrets & Git Hygiene | `.env.local`, `.local/staging-secrets.env`, `.local/backups/`, `.local/accounts.json` gitignored; zero secret hits in staged diff | **PASS** |
| Dependency Vulnerabilities | `npm audit --audit-level=moderate` | **PASS** (0 vulnerabilities) |

## 2. Remaining Low/Operational Recommendations
- **Cloudflare WAF rate limiting:** Add edge rate limiting in Cloudflare dashboard on `/api/command`, `/api/invite`, `/api/receipt/*`, and `/api/whatsapp` before broad launch.
- **Static entrance QR (SEC-04):** Remind gym owners to enable `staff_checkin_only = true` if physical presence verification is required.
- **Bearer-only auth (SEC-05):** Keep API routes Bearer-token authenticated; do not switch mutations to ambient cookies without CSRF tokens.
- **Distributed push/DB consistency (SEC-06):** Monitor exhausted push jobs (`attempts >= 6`) once Cron is enabled in staging.
