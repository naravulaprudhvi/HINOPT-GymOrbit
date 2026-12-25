# API reference

All authenticated HTTP endpoints accept a Supabase access token in the Authorization bearer header. The API verifies the user, then runs user operations through a JWT-scoped database client. Pass the selected gym UUID on each mutation. Sensitive responses use private, no-store cache headers.

| Endpoint | Access | Behavior |
| --- | --- | --- |
| GET /api/health | Public | Application liveness |
| POST /api/command | Authenticated | Domain operation, returns the affected UUID in `id` |
| POST /api/invite | Active gym owner | Email invitation and role assignment, accepts gym, email, role and member UUID for member accounts |
| GET /api/receipt/{id} | Authorized member or desk staff | Generated PDF, 404 for inaccessible receipts |
| GET /api/whatsapp | Meta verification token | Returns the hub challenge |
| POST /api/whatsapp | Signed raw Meta body | Leased event processing, interactive reply, HTTP 503 for retryable failures |
| POST /api/jobs | Scheduler bearer secret | Claims due jobs, checks member consent, reports claimed count |

## Command payload

```json
{
  "gym": "<selected gym UUID>",
  "action": "request",
  "payload": {
    "member": "<member UUID>",
    "plan": "<active plan UUID>",
    "mode": "upi",
    "reference": "<bank transaction reference>",
    "key": "<fresh UUID reused on retry>"
  }
}
```

| Action | Payload fields | Authorization |
| --- | --- | --- |
| onboard, tenant, subscription | name and existing owner Auth UUID, active flag, or until and note | Platform administrator |
| settings | name, phone, address, upi, color, timezone, staff_only | Owner |
| role | user, role, active, member for member assignments | Owner |
| plan | optional id, name, days, price, description, active | Owner |
| member | optional member UUID, name, international phone, emergency, joined, trainer | Owner or staff |
| asset | private path, optional member | Owner for branding, desk staff for photos |
| active, freeze, resume | member, active flag when changing activation | Owner or staff |
| request | member, plan, mode, reference for UPI, key | Desk staff or the member |
| confirm, reject | id, verified=true for confirmation, optional approved start date | Desk staff |
| correction | id, amount, mode, reference, reason, key, verified | Owner |
| checkin | member, entrance gym UUID for self check-in | Desk staff or authorized active member |
| att_checkin, att_checkout | category (`member`/`staff`/`trainer`), member or self, optional entrance gym UUID | Desk staff for members; active member/staff/trainer for self |
| att_record, att_correct | category, member/user, date, status, mandatory 5+ char reason; or attendance id, status, reason | Owner |
| reminder | member, event opened or manually_sent | Desk staff |
| workout, diet | member, title, content array, optional private diet attachment path | Assigned trainer or owner |
| wk_template_save, wk_template_delete | name, goal, experience_level, weekly_days, schedule; or template id | Assigned trainer or owner |
| wk_plan_save, wk_plan_archive, wk_plan_reassign | member, title, goal, experience_level, start_date, end_date, weekly_days, status, content; or plan id; or member + trainer | Assigned trainer or owner (reassign: Owner only) |
| wk_log_save, wk_log_feedback | plan id, session_date, day_of_week, status (`in_progress`/`completed`), completed_exercises, notes; or log id + feedback | Member (self logs) / Assigned trainer or owner (feedback) |
| preferences, push | member, enabled and time, or browser subscription | The member |
| announcement, closure | key and member-visible message | Owner |
| wa_link, wa_unlink | member for linking | The signed-in member |
| messaging_consent | enabled boolean | Owner |

Status 400 indicates invalid input or a constraint failure. Status 401 requires sign-in, 403 indicates insufficient access or an invalid transition, and 409 indicates a provisioning conflict. A rejected origin receives 403. Pass the same request key for network retries. PDF generation is read-only and can be retried independently.

The web workspace uses Supabase's typed client protocol for Auth, Storage and PostgREST reads. Use `member_directory` for status, `gym_summary` for aggregates and member-scoped history tables for details. Always select the gym and page results. Historical receipts use their stored snapshots.

