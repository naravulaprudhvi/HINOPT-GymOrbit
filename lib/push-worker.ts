import * as webpush from 'web-push'
import { privileged } from '@/lib/server'
import { validEndpoint } from '@/lib/domain'
import { isOneSignalConfigured, sendOneSignalNotification } from '@/lib/onesignal'

export const JOB_TITLES: Record<string, string> = {
  message: 'New message',
  payment: 'Payment update',
  renewal: 'Membership renewal reminder',
  renewal_request: 'Renewal request update',
  expiry: 'Membership expiring soon',
  announcement: 'Gym announcement',
  closure: 'Gym schedule update',
  workout: 'Workout schedule updated',
  diet: 'Diet schedule updated',
  attendance: 'Attendance update',
  security: 'Account security notice',
}

const NOTIFICATION_ACTIONS = new Set([
  'comm_create_conversation',
  'comm_send_message',
  'comm_send_renewal_reminder',
  'comm_request_renewal',
  'comm_resolve_renewal_request',
  'announcement',
  'closure',
  'confirm',
  'reject',
  'workout',
  'diet',
  'wk_plan_save',
  'wk_log_feedback',
])

export function isNotificationAction(action: string): boolean {
  return NOTIFICATION_ACTIONS.has(action)
}

export function safeLockScreenBody(kind: string): string {
  if (kind === 'message') return 'You have a new message in Hinopt GymOrbit. Sign in to read it.'
  if (kind === 'payment') return 'Your payment status was updated. Open GymOrbit to view details.'
  if (kind === 'renewal' || kind === 'expiry' || kind === 'renewal_request') {
    return 'Check your membership renewal status in GymOrbit.'
  }
  if (kind === 'workout') return 'Your workout plan was updated. Open GymOrbit to view it.'
  if (kind === 'diet') return 'Your nutrition plan was updated. Open GymOrbit to view it.'
  if (kind === 'security') return 'There was a security update to your GymOrbit account.'
  return 'Open your gym workspace for an update.'
}

export function androidChannelForKind(kind: string): string {
  if (kind === 'message') return 'go_messages'
  if (kind === 'renewal' || kind === 'expiry' || kind === 'renewal_request') return 'go_renewals'
  if (kind === 'announcement' || kind === 'closure') return 'go_announcements'
  if (kind === 'payment') return 'go_payments'
  if (kind === 'workout' || kind === 'diet') return 'go_training'
  if (kind === 'attendance') return 'go_attendance'
  return 'go_system'
}

export function jobDeepLink(kind: string, gymId: string, origin = process.env.APP_ORIGIN): string | undefined {
  if (!origin) return undefined
  const base = origin.replace(/\/$/, '')
  if (kind === 'message') return `${base}/?gym=${gymId}&view=messages`
  if (kind === 'announcement' || kind === 'closure') return `${base}/?gym=${gymId}&view=messages&focus=announcements`
  if (kind === 'renewal' || kind === 'expiry' || kind === 'renewal_request') return `${base}/?gym=${gymId}&view=messages&focus=renewals`
  if (kind === 'payment') return `${base}/?gym=${gymId}&view=payments`
  if (kind === 'workout' || kind === 'diet') return `${base}/?gym=${gymId}&view=training`
  if (kind === 'attendance') return `${base}/?gym=${gymId}&view=attendance`
  return `${base}/?gym=${gymId}`
}

export interface ProcessPushResult {
  ok: boolean
  status: number
  claimed: number
  provider: 'onesignal' | 'webpush' | 'none'
  error?: string
}

export async function processPushJobs(): Promise<ProcessPushResult> {
  const useOneSignal = isOneSignalConfigured()
  const useWebPush = Boolean(
    process.env.VAPID_PRIVATE_KEY && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_SUBJECT,
  )
  if (!useOneSignal && !useWebPush) {
    return { ok: false, status: 503, claimed: 0, provider: 'none', error: 'Push configuration required' }
  }
  if (useWebPush) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT!,
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
      process.env.VAPID_PRIVATE_KEY!,
    )
  }

  const db = privileged()
  const { data: jobs, error } = await db.rpc('claim_push_jobs')
  if (error) {
    return { ok: false, status: 503, claimed: 0, provider: useOneSignal ? 'onesignal' : 'webpush', error: 'Queue unavailable' }
  }

  for (const j of jobs || []) {
    const { data: p, error: pe } = await db
      .from('notification_preferences')
      .select('enabled')
      .eq('gym_id', j.gym_id)
      .eq('member_id', j.member_id)
      .maybeSingle()
    const { data: m, error: me } = await db
      .from('members')
      .select('active,user_id,gyms(active)')
      .eq('gym_id', j.gym_id)
      .eq('id', j.member_id)
      .maybeSingle()
    if (pe || me) continue

    const active = m?.active && (m.gyms as unknown as { active: boolean })?.active
    let retry = false
    let deliveredViaOneSignal = false
    let lastError: string | null = null
    let providerMessageId: string | null = null
    let finalStatus: 'provider_accepted' | 'failed' | 'undeliverable' | 'cancelled' = 'provider_accepted'

    if (!active) {
      finalStatus = 'cancelled'
      lastError = 'Inactive member or gym'
    } else if (!p?.enabled) {
      finalStatus = 'undeliverable'
      lastError = 'Notifications disabled in user preferences'
    } else {
      if (useOneSignal && m?.user_id) {
        const res = await sendOneSignalNotification({
          externalUserIds: [m.user_id],
          title: JOB_TITLES[j.kind] || 'Hinopt GymOrbit',
          body: safeLockScreenBody(j.kind),
          url: jobDeepLink(j.kind, j.gym_id),
          idempotencyKey: `job-${j.id}`,
          androidChannelId: androidChannelForKind(j.kind),
        })
        if (res.ok) {
          deliveredViaOneSignal = true
          providerMessageId = res.id || null
        } else if (!res.skipped) {
          retry = true
          lastError = (res.error || 'OneSignal delivery failed').slice(0, 240)
          finalStatus = 'failed'
        }
      }

      if (!deliveredViaOneSignal && useWebPush) {
        const { data: subs, error: se } = await db
          .from('push_subscriptions')
          .select('*')
          .eq('gym_id', j.gym_id)
          .eq('member_id', j.member_id)
        if (se) {
          lastError = 'Failed to load push subscriptions'
          finalStatus = 'failed'
          retry = true
        } else if (!subs.length && !m?.user_id) {
          finalStatus = 'undeliverable'
          lastError = 'No login account or push subscription'
          retry = false
        } else {
          for (const sub of subs) {
            const { data: sent, error: le } = await db
              .from('notification_logs')
              .select('id')
              .eq('job_id', j.id)
              .eq('subscription_id', sub.id)
              .maybeSingle()
            if (le) {
              retry = true
              finalStatus = 'failed'
              continue
            }
            if (sent) continue
            let outcome = 'accepted'
            try {
              if (!validEndpoint(sub.endpoint)) throw Object.assign(Error(), { statusCode: 410 })
              const details = webpush.generateRequestDetails(
                sub.subscription,
                JSON.stringify({ tag: j.id }),
                { TTL: 1800 },
              )
              const resp = await fetch(details.endpoint, {
                method: 'POST',
                headers: details.headers as Record<string, string>,
                body: details.body ? new Uint8Array(details.body).buffer : undefined,
                redirect: 'error',
                signal: AbortSignal.timeout(5000),
              })
              if (!resp.ok) throw Object.assign(Error('Push service unavailable'), { statusCode: resp.status })
            } catch (err) {
              const status = (err as { statusCode?: number }).statusCode
              if (status === 404 || status === 410) {
                await db.from('push_subscriptions').delete().eq('id', sub.id)
                outcome = 'expired'
              } else {
                retry = true
                finalStatus = 'failed'
                lastError = `WebPush HTTP ${status || 'error'}`
                continue
              }
            }
            const logged = await db
              .from('notification_logs')
              .insert({ gym_id: j.gym_id, job_id: j.id, subscription_id: sub.id, outcome })
            if (logged.error) {
              retry = true
              finalStatus = 'failed'
            }
          }
        }
      }
    }

    if (retry) {
      await db.from('notification_jobs').update({
        status: 'failed',
        last_error: lastError,
        updated_at: new Date().toISOString(),
      }).eq('id', j.id)
      console.warn('[push-worker] job failed; will retry', { id: j.id, kind: j.kind, error: lastError })
    } else {
      await db.from('notification_jobs').update({
        status: finalStatus,
        last_error: lastError,
        provider_message_id: providerMessageId,
        completed_at: finalStatus === 'provider_accepted' ? new Date().toISOString() : null,
        cancelled_at: finalStatus === 'cancelled' ? new Date().toISOString() : null,
        cancel_reason: finalStatus === 'cancelled' ? lastError : null,
        updated_at: new Date().toISOString(),
      }).eq('id', j.id)
    }
  }

  return { ok: true, status: 200, claimed: (jobs || []).length, provider: useOneSignal ? 'onesignal' : 'webpush' }
}

/**
 * Bounded queue drainer for bulk bursts (>12 jobs) and scheduled recovery.
 * Stops cleanly on empty batch, error, maxBatches, or maxMs time budget.
 */
export async function drainPushJobs(opts?: { maxBatches?: number; maxMs?: number; step?: () => Promise<ProcessPushResult> }): Promise<ProcessPushResult> {
  const maxBatches = Math.max(1, Math.min(25, opts?.maxBatches ?? 10))
  const maxMs = Math.max(1000, Math.min(25000, opts?.maxMs ?? 15000))
  const step = opts?.step ?? processPushJobs
  const started = Date.now()
  let totalClaimed = 0
  let last: ProcessPushResult = { ok: true, status: 200, claimed: 0, provider: 'none' }

  for (let i = 0; i < maxBatches; i++) {
    if (Date.now() - started >= maxMs) break
    last = await step()
    if (!last.ok) return { ...last, claimed: totalClaimed }
    totalClaimed += last.claimed
    if (last.claimed < 12) break
  }
  return { ...last, claimed: totalClaimed }
}
