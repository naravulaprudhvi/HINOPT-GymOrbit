# Performance Report — Hinopt GymOrbit QA Pass

Date: 2026-12-25  
Target: `https://hinopt-gymorbit.vercel.app/` (measured from local Windows workstation over HTTPS)

## Measured Single-Request Latencies
| Endpoint / Flow | HTTP Status | Latency (ms) |
| --- | --- | --- |
| `RPC gym_summary` | `200` | `293 ms` |
| `POST /api/jobs` (unauth guard) | `401` | `364 ms` |
| `GET /api/receipt/<invalid>` (unauth guard) | `401` | `410 ms` |
| `POST /api/invite` (unauth guard) | `401` | `455 ms` |
| `GET /` (SSR HTML) | `200` | `470 ms` |
| `POST /api/command` (unauth guard) | `401` | `510 ms` |
| `GET /api/whatsapp/simulator` (unauth guard) | `401` | `511 ms` |
| `POST /api/whatsapp` (disabled webhook) | `403` | `512 ms` |
| `GET /api/health` | `200` | `607 ms` |
| Auth login (`owner1`) | `200` | `693 ms` |
| UI Login Interactive (Playwright) | `200` | `742 ms` |
| `GET /api/receipt/[id]` (PDF generation) | `200` | `1199 ms` |
| `GET /api/whatsapp/simulator` (authorized) | `200` | `2390 ms` |

## Observations
- Core API guards respond in `364–607 ms` over international TLS (Vercel edge `bom1` → function `iad1`).
- `RPC gym_summary` is fast (`293 ms`).
- On-demand multilingual PDF generation (`1199 ms`) is acceptable for single receipt downloads.
## `BUG-02` Before vs. After Optimization (`GET /api/whatsapp/simulator`)
- **Before (`67afeec`):** `2390 ms`
- **After (`0585ed9`, parallelized RLS reads):** Cold `2625 ms` → Warm **`1828 ms`**, **`1747 ms`** (~24–27% warm reduction; remaining latency is cross-region Vercel `iad1` ↔ Supabase network RTT).

## Lighthouse 12.8.2 Audit (`https://hinopt-gymorbit.vercel.app/`)
| Metric | Result | Target |
| --- | --- | --- |
| **First Contentful Paint (FCP)** | **`0.8 s`** | `< 1.8 s` (PASS) |
| **Largest Contentful Paint (LCP)** | **`2.3 s`** | `< 2.5 s` (PASS) |
| **Total Blocking Time (TBT)** | **`80 ms`** | `< 200 ms` (PASS) |
| **Cumulative Layout Shift (CLS)** | **`0`** | `< 0.1` (PASS) |
| **Speed Index** | **`0.9 s`** | `< 3.4 s` (PASS) |

## Authenticated Multi-User `k6` Load Test (All 5 Roles, Isolated CI — Run `51776377817`)
- **Profile:** 15 concurrent authenticated VUs across `admin`, `owner`, `staff`, `trainer`, and `member` against isolated `http://127.0.0.1:3000` + `http://127.0.0.1:54321` (never production).
- **Verified Results (`bdf7a20`):**
  - **`cron /api/jobs 200`:** **`3/3` PASS (`0` fails)** — `.env.local` `CRON_SECRET` fix verified!
  - **`trainer att_checkin 200 or 429`:** **`148/148` PASS (`0` fails)** — HTTP `429` rate-limit status fix verified!
  - **`staff att_checkin`:** **`120` returned `200`**, `26` rate-limited with `429` (exact `120 req/min` PostgreSQL guard).
  - **`staff att_correct`:** **`118` returned `403`**, `28` rate-limited with `429`.
  - **`owner gym_summary 200`:** **`102/102` PASS**
  - **`owner simulator 200`:** **`102/102` PASS**
  - **`trainer workout_plans 200`:** **`148/148` PASS**
  - **`member simulator 200`:** **`127/127` PASS**
  - **`member wk_plan_save 403`:** **`127/127` PASS**
  - **`admin gyms 200`:** **`150/150` PASS**
- Prior run `51775628979` measured `p(95) = 19.40 ms`, `avg = 9.35 ms`, `max = 79.42 ms` across `1,218` requests (`670` complete iterations).
