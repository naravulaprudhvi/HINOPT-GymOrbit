'use client'

import { api } from './browser'

interface OneSignalSdk {
  init: (config: Record<string, unknown>) => Promise<void>
  login: (externalId: string, jwtToken?: string) => Promise<void>
  logout: () => Promise<void>
  Notifications?: {
    requestPermission?: () => Promise<void>
    permission?: boolean
  }
  User?: {
    PushSubscription?: {
      optIn?: () => Promise<void>
      optOut?: () => Promise<void>
    }
  }
}

declare global {
  interface Window {
    OneSignal?: OneSignalSdk
    OneSignalDeferred?: Array<(sdk: OneSignalSdk) => void | Promise<void>>
  }
}

interface IdentityResponse {
  configured?: boolean
  appId?: string
  externalId?: string
  jwtToken?: string | null
  identityHash?: string | null
  verificationMode?: 'jwt' | 'hmac'
}

let initPromise: Promise<OneSignalSdk | null> | null = null

export function isOneSignalWebConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID?.trim())
}

function loadOneSignalScript(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve()
  const existing = document.querySelector('script[data-onesignal-sdk="true"]')
  if (existing) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js'
    script.defer = true
    script.dataset.onesignalSdk = 'true'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Failed to load OneSignal Web SDK.'))
    document.head.appendChild(script)
  })
}

async function getSdk(appId: string): Promise<OneSignalSdk | null> {
  if (typeof window === 'undefined' || !appId) return null
  if (initPromise) return initPromise
  initPromise = (async () => {
    window.OneSignalDeferred = window.OneSignalDeferred || []
    await loadOneSignalScript()
    return await new Promise<OneSignalSdk | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), 8000)
      window.OneSignalDeferred!.push(async (OneSignal) => {
        try {
          await OneSignal.init({
            appId,
            allowLocalhostAsSecureOrigin:
              window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1',
            serviceWorkerPath: '/OneSignalSDKWorker.js',
            serviceWorkerParam: { scope: '/onesignal/' },
            notifyButton: { enable: false },
          })
          clearTimeout(timer)
          resolve(OneSignal)
        } catch {
          clearTimeout(timer)
          resolve(null)
        }
      })
    })
  })()
  return initPromise
}

async function fetchVerifiedIdentity(): Promise<{
  configured: boolean
  appId?: string
  externalId?: string
  token?: string
  error?: string
}> {
  const res = await api('/api/onesignal/identity')
  if (!res.ok) return { configured: false, error: 'Unable to verify notification identity.' }
  const data = (await res.json()) as IdentityResponse
  if (!data.configured || !data.appId || !data.externalId) {
    return { configured: Boolean(data.configured) }
  }
  // Prefer short-lived v16 HS256 JWT when configured; fall back to legacy HMAC hash.
  const token = data.jwtToken || data.identityHash || ''
  if (!token) {
    return { configured: true, error: 'OneSignal identity verification token unavailable.' }
  }
  return { configured: true, appId: data.appId, externalId: data.externalId, token }
}

export async function bindOneSignalWebIdentity(): Promise<{ configured: boolean; bound: boolean }> {
  const identity = await fetchVerifiedIdentity()
  if (!identity.configured || !identity.appId || !identity.externalId || !identity.token) {
    return { configured: identity.configured, bound: false }
  }
  const sdk = await getSdk(identity.appId)
  if (!sdk) return { configured: true, bound: false }
  await sdk.login(identity.externalId, identity.token)
  return { configured: true, bound: true }
}

export async function setOneSignalWebOptIn(enabled: boolean): Promise<{ handled: boolean; error?: string }> {
  if (!isOneSignalWebConfigured()) return { handled: false }
  const identity = await fetchVerifiedIdentity()
  if (!identity.configured) return { handled: false, error: identity.error }
  if (!identity.appId || !identity.externalId || !identity.token) {
    return { handled: false, error: identity.error || 'OneSignal identity verification token unavailable.' }
  }
  const sdk = await getSdk(identity.appId)
  if (!sdk) return { handled: false, error: 'OneSignal Web SDK unavailable on this browser.' }
  await sdk.login(identity.externalId, identity.token)
  if (enabled) {
    if (sdk.Notifications?.requestPermission) await sdk.Notifications.requestPermission()
    await sdk.User?.PushSubscription?.optIn?.()
  } else {
    await sdk.User?.PushSubscription?.optOut?.()
  }
  return { handled: true }
}

export async function logoutOneSignalWeb(): Promise<void> {
  if (!initPromise) return
  try {
    const sdk = await initPromise
    await sdk?.logout?.()
  } catch {
    // Do not block sign-out if OneSignal SDK fails to unload.
  }
}
