import { Capacitor } from '@capacitor/core'
import OneSignal from 'onesignal-cordova-plugin'

type WinCfg = Window & {
  GYMORBIT_CONFIG?: { oneSignalAppId?: string }
  __gymorbitOneSignalLogin?: (userId: string) => void
  __gymorbitOneSignalLogout?: () => void
  __gymorbitRequestPushPermission?: () => Promise<boolean>
}

let initialized = false

function routeFromNotificationUrl(rawUrl?: string) {
  if (!rawUrl) return
  try {
    const u = new URL(rawUrl)
    const view = u.searchParams.get('view')
    const focus = u.searchParams.get('focus')
    if (!view) return
    const next = new URL(window.location.href)
    next.searchParams.set('view', view)
    if (focus) next.searchParams.set('focus', focus)
    else next.searchParams.delete('focus')
    window.history.replaceState({}, '', next.toString())
    window.dispatchEvent(new PopStateEvent('popstate'))
  } catch {
    // Ignore malformed deep links.
  }
}

export function initOneSignalNative(): void {
  if (initialized) return
  if (!Capacitor.isNativePlatform()) return
  const w = window as WinCfg
  const appId = (w.GYMORBIT_CONFIG?.oneSignalAppId || '').trim()
  if (!appId) return
  initialized = true
  try {
    OneSignal.initialize(appId)
    OneSignal.Notifications.addEventListener('click', (event: unknown) => {
      const notif = (event as { notification?: { launchURL?: string } })?.notification
      routeFromNotificationUrl(notif?.launchURL)
    })

    w.__gymorbitRequestPushPermission = async () => {
      try {
        const granted = await OneSignal.Notifications.requestPermission(false)
        return Boolean(granted)
      } catch {
        return false
      }
    }

    w.__gymorbitOneSignalLogin = (userId: string) => {
      try {
        if (userId) {
          OneSignal.login(userId)
          // Prompt gently once after login only if user has not already decided.
          void OneSignal.Notifications.canRequestPermission?.().then((canAsk: boolean) => {
            if (canAsk) void OneSignal.Notifications.requestPermission(false)
          }).catch(() => {})
        }
      } catch {
        // Non-fatal: never block authentication if push SDK fails.
      }
    }

    w.__gymorbitOneSignalLogout = () => {
      try {
        OneSignal.logout()
      } catch {
        // Non-fatal: never block sign-out.
      }
    }
  } catch {
    initialized = false
  }
}
