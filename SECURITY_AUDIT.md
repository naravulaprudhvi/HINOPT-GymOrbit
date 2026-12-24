# Security Audit — Hinopt GymOrbit

Audit date: 2026-12-24
Scope: All 8 Supabase SQL migrations, `supabase/tests/isolation.sql`, all API routes under `app/api/`, shared libraries under `lib/`, React components under `components/`, `next.config.mjs`, `public/sw.js`, `scripts/local.mjs`, and npm dependency tree.

## 1. Controls Verified (Strong)

| Domain | Control | Location | Result |
| --- | --- | --- | --- |
| Multi-tenant DB Isolation | `gym_id` on every tenant table + composite FKs (`(gym_id, member_id)`, `(gym_id, plan_id)`, `(gym_id, payment_id)`, `(gym_id, user_id)`) | `supabase/migrations/202612240001_schema.sql` | PASS (pgTAP confirms `23503` rejection) |
| Row-Level Security | RLS enabled + `revoke all from public, anon, authenticated` on all 22 tables; read-only views use `security_invoker=true` | `202612240001_schema.sql`, `202612240003_reporting.sql`, `202612240007_payment_corrections.sql` | PASS (pgTAP 17/17) |
| Direct Write Protection | No direct `INSERT`/`UPDATE`/`DELETE` grants to `authenticated`; mutations flow through `SECURITY DEFINER` RPCs with `set search_path` | `202612240002_commands.sql`–`202612240008_messaging_consent.sql` | PASS (pgTAP confirms `42501`) |
| Role Enforcement | Server/DB derives actor from `auth.uid()` and checks `private.gym_role(g)` / `private.is_admin()`; never trusts client-supplied role | `lib/server.ts`, `private.gym_role` | PASS |
| Service-Role Confinement | `privileged()` only called in `/api/invite`, `/api/jobs`, `/api/whatsapp`; zero imports in client components | Verified by workspace grep | PASS |
| Financial Integrity | `FOR UPDATE` row locking on payment + member, `verified='true'` requirement, idempotent `request_key`, unique `transaction_reference`, atomic term+payment+receipt+notification insert, immutable `payment_corrections` | `202612240002_commands.sql`, `202612240007_payment_corrections.sql` | PASS (Vitest concurrent confirm + pgTAP) |
| Private Storage & Receipts | Private `gym-private` bucket with tenant/member folder RLS; `/api/receipt/[id]` verifies JWT + RLS and returns `Cache-Control: private, no-store`; foreign/trainer access returns `404` | `202612240003_reporting.sql`, `app/api/receipt/[id]/route.ts` | PASS |
| Webhook Security | Raw-body HMAC-SHA256 verified via `crypto.timingSafeEqual`; rejects messages >23h old or future >120s; `claim_webhook` lease prevents replay/duplicates; `phone_number_id` filter | `lib/whatsapp.ts`, `app/api/whatsapp/route.ts`, `202612240005_webhook.sql` | PASS |
| WhatsApp Identity Binding | Phone number alone grants zero data; 5-minute single-use UUID `LINK` challenge from authenticated member profile + active `gym_users` re-verification | `app/api/whatsapp/route.ts`, `202612240006_member_services.sql` | PASS (Vitest) |
| Push Security | `CRON_SECRET` Bearer auth, `claim_push_jobs` restricted to `service_role`, HTTPS endpoint domain allowlist (no credentials/port/localhost), `redirect:'error'`, generic lock-screen text | `lib/domain.ts`, `app/api/jobs/route.ts`, `public/sw.js` | PASS |
| CSV Formula Injection | `csvCell()` prefixes leading `=`, `+`, `@`, `-` with `'` and quotes cells | `lib/domain.ts`, `components/Directory.tsx` | PASS (Vitest) |
| Security Headers | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `frame-ancestors 'none'; object-src 'none'; base-uri 'self'`, `poweredByHeader: false` | `next.config.mjs` | PASS |
| Request Validation & Rate Limit | Zod validation, 44 KB body cap on `/api/command`, 1 MB cap on `/api/whatsapp`, 120 actions/min/actor DB limit on `gym_command` | `app/api/command/route.ts`, `202612240004_operations.sql` | PASS |
| Local Bootstrap Guard | `scripts/local.mjs` refuses to run unless `API_URL` hostname is `127.0.0.1` | `scripts/local.mjs` | PASS |
| Dependency Vulnerabilities | `npm audit --audit-level=moderate` | `package-lock.json` | PASS (`0 vulnerabilities`) |
| Secret Exclusion | `.env.local` and `.local/` are in `.gitignore`; zero real secrets committed | `.gitignore` | PASS |

## 2. Findings & Hardening Recommendations (Low / Medium)

| ID | Severity | Finding | Current Mitigation | Recommended Action Before Broad Rollout |
| --- | --- | --- | --- | --- |
| SEC-01 | Low | `messaging_consent`, `disconnect_whatsapp`, and `correct_payment` bypass the `gym_command` 120/min audit-log rate limit | All three enforce `auth.uid()`, strict role/tenant checks, and `correct_payment` enforces `request_key` idempotency | Add Cloudflare WAF rate-limiting rules on `/api/command`, `/api/invite`, `/api/receipt/*`, and `/api/whatsapp` |
| SEC-02 | Low | `POST /api/invite` creates the Auth user before running the `role` RPC; if RPC fails, an unassigned Auth account remains | Returns HTTP `409` with instructions; unassigned Auth users have zero gym access under RLS | Periodically clean up unaccepted Auth invitations or add an owner retry flow using Auth UUID |
| SEC-03 | Low | `Content-Security-Policy` sets `frame-ancestors`, `object-src`, and `base-uri` but not `default-src`/`script-src`/`connect-src` | React escapes output by default; no `dangerouslySetInnerHTML` used | Add full CSP directives in staging after verifying Supabase URL, blob PDF downloads, QR data URLs, and service worker |
| SEC-04 | Low | Static printed entrance QR can be photographed for remote check-in | Gym owners can toggle `staff_checkin_only = true` in Gym settings | Document risk for owners; implement short-lived rotating entrance QR in a future release if required |
| SEC-05 | Low | `sameOrigin(req)` permits requests without an `Origin` header | APIs use Bearer JWTs rather than ambient cookies, preventing classic CSRF | Retain Bearer-only auth; never switch mutations to cookie auth without adding CSRF tokens |
| SEC-06 | Info | Provider send + DB commit cannot be one distributed transaction | `notification_logs` tracks per-device sends; `claim_webhook` leases events; DB uniqueness prevents double membership extensions | Monitor exhausted push jobs (`attempts >= 6`) and alert on repeated `503` webhook responses |

## 3. Secrets & Git Hygiene Check
- Verified client code (`components/`, non-API `app/`) has zero references to `SUPABASE_SERVICE_ROLE_KEY`, `privileged()`, `META_ACCESS_TOKEN`, `META_APP_SECRET`, `VAPID_PRIVATE_KEY`, or `CRON_SECRET`.
- Staged commit scan will run prior to Git commit/push.
