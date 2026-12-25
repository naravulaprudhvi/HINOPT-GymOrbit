# WhatsApp Simulator & Provider Architecture — Hinopt GymOrbit

## Overview
Hinopt GymOrbit uses a **shared server-side provider abstraction** (`lib/whatsapp-provider.ts`) and a **shared backend assistant router** (`lib/whatsapp-assistant.ts`):

- **`MockWhatsAppProvider`** (active when `WHATSAPP_PROVIDER=mock`):
  - Never calls `graph.facebook.com`.
  - Requires zero `META_*` credentials.
  - Persists all messages, interactive menus, reminders, delivery statuses, failures, and retries in PostgreSQL (`public.whatsapp_sim_messages`).
  - Restricted strictly to `is_demo = true` gyms (unless server explicitly overrides with `ALLOW_NON_DEMO_SIMULATOR=true`, default unset/`false`).
- **`MetaWhatsAppProvider`** (preserved for future activation when `WHATSAPP_PROVIDER=meta`, `WHATSAPP_ENABLED=true`, and `WHATSAPP_OPERATOR_AUTHORIZED=true`):
  - Uses existing HMAC-SHA256 webhook verification, replay lease (`claim_webhook`), and 5-minute single-use `LINK` challenge in `app/api/whatsapp/route.ts`.

## Supported Assistant Workflows (17)
Welcome/menu, account link status, membership status, expiry date, available plans, renewal selection, real **pending** payment request creation (`gym_command`), payment status, demo PDF receipt access, attendance history, workout schedule, diet schedule, trainer details (`gym_staff_directory`), gym contact info, multi-gym switching, help menu, and invalid input handling — with **English + Telugu + transliterated Telugu** commands (e.g., `namaskaram`, `సభ్యత్వం`, `రసీదు`, `వ్యాయామం`, `ఆహారం`, `హాజరు`, `గడువు`).

## Security Controls
- Browser/client inputs can **never** switch the server provider to `meta`.
- Trainer, unauthenticated, cross-gym, and non-demo-gym callers receive HTTP `401`/`403`.
- Members can only access/send in **their own** conversation (`403` on impersonation) and cannot reset history (`403`).
- Direct client SQL writes to `whatsapp_sim_messages` are denied (`42501`); RLS allows `owner`/`staff` read on own gym and `member` read on own thread only.
- Simulated payments never auto-confirm; they enter `pending` and require authorized staff verification.
- Demo payments and receipts are auto-stamped `is_demo = true` and cannot be reclassified as production (`P0001`).

## API Endpoint
`GET /api/whatsapp/simulator?gym=<uuid>&member=<uuid>` — fetches authorized conversation & member list.  
`POST /api/whatsapp/simulator` — actions: `send`, `remind`, `bulk_remind`, `retry`, `reset`.
