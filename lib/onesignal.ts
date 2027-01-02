import { createHmac } from 'node:crypto'

export interface OneSignalSendInput {
  externalUserIds: string[]
  title: string
  body: string
  url?: string
  idempotencyKey?: string
  androidChannelId?: string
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
 * Computes OneSignal Identity Verification HMAC-SHA256 hash on the server (legacy mode).
 * Prevents clients from impersonating another Supabase user ID.
 */
export function computeOneSignalIdentityHash(userId: string): string | null {
  const restKey = (process.env.ONESIGNAL_REST_API_KEY || '').trim()
  if (!restKey || !userId) return null
  return createHmac('sha256', restKey).update(userId).digest('hex')
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

/**
 * Signs a short-lived HS256 JWT for OneSignal v16 Identity Verification
 * (`OneSignal.login(externalId, jwtToken)`) when ONESIGNAL_IDENTITY_JWT_SECRET is set.
 */
export function computeOneSignalIdentityJwt(userId: string, ttlSeconds = 300): string | null {
  const secret = (process.env.ONESIGNAL_IDENTITY_JWT_SECRET || '').trim()
  const appId = oneSignalAppId()
  if (!secret || !userId) return null
  const now = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = base64Url(
    JSON.stringify({
      iss: appId || 'hinopt-gymorbit',
      sub: userId,
      iat: now,
      exp: now + Math.max(60, Math.min(ttlSeconds, 3600)),
    }),
  )
  const sig = base64Url(createHmac('sha256', secret).update(`${header}.${payload}`).digest())
  return `${header}.${payload}.${sig}`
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
  if (input.androidChannelId) {
    payload.android_channel_id = input.androidChannelId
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
    const text = await res.text()
    if (!res.ok) {
      return { ok: false, error: `OneSignal HTTP ${res.status}: ${text.slice(0, 200)}` }
    }
    const data = JSON.parse(text || '{}') as { id?: string; errors?: unknown }
    if (!data.id && data.errors) {
      return { ok: false, error: `OneSignal rejected: ${JSON.stringify(data.errors).slice(0, 200)}` }
    }
    return { ok: true, id: data.id }
  } catch (err) {
    return { ok: false, error: (err as Error).message || 'OneSignal request failed.' }
  }
}
