# Meta WhatsApp Cloud API — Future Production Activation Checklist

**Current status:** Deferred. The real Meta integration code (`lib/whatsapp.ts`, `MetaWhatsAppProvider`, `app/api/whatsapp/route.ts`) is preserved and fixture-tested, while client demos run on `MockWhatsAppProvider`.

Do **not** execute these steps until client approval and cost authorization are granted.

## Migration Checklist
1. **Meta Developer App:** Create a Business App at https://developers.facebook.com and add the **WhatsApp** product.
2. **WhatsApp Business Account & Number:** Register and verify your gym/platform sender phone number in Meta Business Manager (test with Meta's free test number first).
3. **Permanent System User Token:** Create a System User with `whatsapp_business_messaging` permission and generate `META_ACCESS_TOKEN`.
4. **Collect App Credentials:**
   - `META_GRAPH_VERSION` (current version shown in dashboard, e.g., `v24.0`)
   - `META_PHONE_NUMBER_ID`
   - `META_APP_SECRET` (App Settings → Basic)
   - `NEXT_PUBLIC_WA_ASSISTANT_E164` (sender number in `+` E.164 format)
   - Generate random `META_VERIFY_TOKEN`.
5. **Configure Secrets Securely:** Store `META_ACCESS_TOKEN`, `META_APP_SECRET`, and `META_VERIFY_TOKEN` via `npx wrangler secret put <NAME>`. Set `NEXT_PUBLIC_WA_ASSISTANT_E164` at build time.
6. **Webhook Registration:** Point Meta webhook callback URL to `https://<your-domain>/api/whatsapp` with `META_VERIFY_TOKEN`, and subscribe to `messages`. Verify handshake returns HTTP `200` with `hub.challenge`.
7. **Messaging Consent & Templates:**
   - Verify Meta's current 24-hour customer-service window rules and category pricing at https://business.whatsapp.com/products/platform-pricing.
   - Submit & approve message templates if outbound reminders outside the 24-hour window are later added.
   - Have each gym owner explicitly opt in via **Gym settings → Authorize official replies**.
8. **Switch Provider (After Approval):**
   - Set `WHATSAPP_OPERATOR_AUTHORIZED=true`
   - Set `WHATSAPP_ENABLED=true`
   - Set `WHATSAPP_PROVIDER=meta`
   - Redeploy Worker.
9. **Live Verification:** Test forged signature rejection (`403`), one-time `LINK <code>` pairing from Member Profile, interactive menu reply, renewal request creation (`pending`), receipt link, and multi-gym switching using a verified test handset.
10. **Rollback:** Set `WHATSAPP_ENABLED=false` (and `WHATSAPP_PROVIDER=mock` if returning to demo mode) and redeploy. Free manual `wa.me` links remain unaffected.
