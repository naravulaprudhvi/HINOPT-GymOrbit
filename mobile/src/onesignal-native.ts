import { Capacitor } from '@capacitor/core'
import OneSignal from 'onesignal-cordova-plugin'

type WinCfg = Window & {
  GYMORBIT_CONFIG?: { oneSignalAppId?: string }
  __gymorbitOneSignalLogin?: (userId: string) => void
  __gymorbitOneSignalLogout?: () => void
}

let initialized = false

export function initOneSignalNative(): void {
  if (initialized) return
  if (!Capacitor.isNativePlatform()) return
  const w = window as WinCfg
  const appId = (w.GYMORBIT_CONFIG?.oneSignalAppId || '').trim()
  if (!appId) return
  initialized = true
  try {
    OneSignal.initialize(appId)
    w.__gymorbitOneSignalLogin = (userId: string) => {
      try {
        if (userId) {
          OneSignal.login(userId)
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
