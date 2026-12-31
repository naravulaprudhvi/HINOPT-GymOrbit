import { createHmac } from 'node:crypto'

export interface OneSignalSendInput {
  externalUserIds: string[]
  title: string
  body: string
  url?: string
  idempotencyKey?: string
}

export interface OneSignalSendResult {
  ok: boolean
  skipped?: boolean
  id?: string
  error?: string
}

export function isOneSignalConfigured(): boolean {
  const appId = (process.env.ONESIGNAL_APP_ID || process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID || '').trim()
  const restKey = (process.env.ONESIGNAL_REST_API_KEY || '').trim()
  return Boolean(appId && restKey)
}

export function oneSignalAppId(): string {
  return (process.env.ONESIGNAL_APP_ID || process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID || '').trim()
}

/**
 * Computes OneSignal Identity Verification HMAC-SHA256 hash on the server.
 * Prevents clients from impersonating another Supabase user ID.
 */
export function computeOneSignalIdentityHash(userId: string): string | null {
  const restKey = (process.env.ONESIGNAL_REST_API_KEY || '').trim()
  if (!restKey || !userId) return null
  return createHmac('sha256', restKey).update(userId).digest('hex')
}

export async function sendOneSignalNotification(input: OneSignalSendInput): Promise<OneSignalSendResult> {
  if (!isOneSignalConfigured()) {
    return { ok: false, skipped: true, error: 'OneSignal credentials not configured.' }
  }
  const appId = oneSignalAppId()
  const restKey = (process.env.ONESIGNAL_REST_API_KEY || '').trim()
  const recipients = Array.from(new Set(input.externalUserIds.filter(Boolean)))
  if (!recipients.length) {
    return { ok: false, skipped: true, error: 'No eligible recipients.' }
  }

  // Keep lock-screen content concise and non-sensitive.
  const safeTitle = input.title.trim().slice(0, 80) || 'Hinopt GymOrbit'
  const safeBody = input.body.trim().slice(0, 180) || 'Open your gym workspace for an update.'

  const payload: Record<string, unknown> = {
    app_id: appId,
    target_channel: 'push',
    include_aliases: { external_id: recipients },
    headings: { en: safeTitle },
    contents: { en: safeBody },
  }
  if (input.url && input.url.startsWith('https://')) {
    payload.url = input.url
  }
  if (input.idempotencyKey) {
    payload.idempotency_key = input.idempotencyKey.slice(0, 64)
  }

  try {
    const res = await fetch('https://api.onesignal.com/notifications', {
      method: 'POST',
      headers: {
        Authorization: `Key ${restKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(7000),
    })
    if (!res.ok) {
      return { ok: false, error: `OneSignal HTTP ${res.status}` }
    }
    const data = (await res.json()) as { id?: string }
    return { ok: true, id: data.id }
  } catch (err) {
    return { ok: false, error: (err as Error).message || 'OneSignal request failed.' }
  }
}
