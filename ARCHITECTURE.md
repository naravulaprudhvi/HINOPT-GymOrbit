# Architecture

The Next.js App Router serves the application shell and API routes. A single React workspace selects role-specific navigation after Supabase Auth establishes the session. The PWA shares those routes. Tenant selection is a query filter. Authorization comes from current database relationships on every operation.

| Path | Authority | Result |
| --- | --- | --- |
| Browser reads | User JWT, PostgREST, RLS | Filtered gym, directory, reports and history |
| Browser writes | Bearer token, verified user, Zod envelope, database command | Authorized transaction and audit record |
| Receipt download | Verified user and receipt RLS | On-demand PDF with the original sale snapshot |
| Manual reminder | Authorized directory and reminder log | Encoded wa.me link plus separate staff attestation |
| Official assistant | Meta HMAC, unique event lease, verified account link | Interactive menu, scoped lookups, renewal RPC or signed-in portal link |
| Push | Cron bearer secret, service-only claim RPC, VAPID | Consented device update with a generic lock-screen message |

The service-role client is confined to server-side provider adapters and provisioning. Database commands derive the actor from Auth. A privileged WhatsApp renewal resolves the linked member again and enters the ordinary renewal command with that identity. Financial facts and entitlements stay in PostgreSQL. The API downloads private files using user-scoped access.

The OpenNext build packages Next route handlers into a Worker with Node compatibility. PDF generation is on demand. QR generation and camera decoding run in the browser. The service worker caches a public offline page and handles push clicks. Changing gyms remounts workspace views.

The owner summary aggregates the complete tenant ledger. Directory and history views use stable paging. The operations forms load tenant-visible selector choices in batches. Large gyms should load-test these selectors and the renewal query with representative member counts before launch.

