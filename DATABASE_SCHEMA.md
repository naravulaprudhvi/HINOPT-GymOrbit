# Database schema

Apply files under `supabase/migrations` in numeric order. Postgres assigns UUIDs. Tenant-owned tables carry a gym foreign key. Member, plan, trainer and payment relationships use a tenant-scoped composite reference. Auth users and platform transport events have platform scope.

| Relation | Purpose |
| --- | --- |
| gyms, profiles, gym_users, platform_admins | Branding, UPI, timezone, sign-in identity, current tenant roles and platform operators |
| members, plans | Gym-scoped member code and normalized phone, trainer, duration in days, INR price and availability |
| memberships, membership_freezes | Historical paid terms, saved price, freeze and resume periods |
| payments, renewal_requests | Cash/UPI requests and verification state. The view selects pending payments from the same ledger |
| receipts, payment_corrections | Unique per-payment receipt, original sale details, immutable correction history |
| attendance, attendance_corrections | Multi-category (`member`, `staff`, `trainer`) server-timestamped check-in/out, local gym date, status (`present`, `absent`, `leave`, `checked_in`, `checked_out`, `corrected`), and immutable owner-only correction audit trail |
| workout_plans, workout_templates, workout_logs, diet_plans | Structured trainer-managed weekly workout schedules (one active plan per member, archived history, reusable gym templates, member session logs with partial save/resume & trainer feedback) and private diet attachment path |
| push_subscriptions, notification_preferences | Device capabilities, consent and local reminder time |
| notification_jobs, notification_logs | Dedupe key, attempt count, due time, completion and per-device outcome |
| whatsapp_reminder_logs | Manual link opening and independent sending acknowledgement |
| whatsapp_account_links, whatsapp_sessions, webhook_events | Single-use proof, selected tenant and provider retry protection |
| audit_logs, gym_subscriptions | Actor, operation, subject and SaaS subscription validity |
| member_directory, gym_summary | Security-invoker member status and owner/reception aggregates |

A paid term includes both its start and end date. Confirmation locks the pending payment and the member, selects the later of approved start or previous end plus one day, then inserts exactly one term. The plan name, price and duration are captured at request time. The directory groups contiguous paid terms to report remaining coverage. Resume shifts entitlement by the number of frozen days. Historical payment corrections require owner verification and retain previous amounts and references.

The private bucket uses `gym-id/member-id/object-id` paths and `gym-id/gym-id/object-id` for branding. Changes to policies, date arithmetic and grants belong in a new migration. Development-only sample data is in `supabase/seed.sql`. Use `npm run local` to attach real local Auth identities to those fixtures.

