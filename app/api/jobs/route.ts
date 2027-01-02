import * as webpush from 'web-push'
import { privileged, fail } from '@/lib/server'
import { validEndpoint } from '@/lib/domain'
import { isOneSignalConfigured, sendOneSignalNotification } from '@/lib/onesignal'

const JOB_TITLES: Record<string, string> = {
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

function safeLockScreenBody(kind: string): string {
  if (kind === 'message') return 'You have a new message in Hinopt GymOrbit. Sign in to read it.'
  if (kind === 'payment') return 'Your payment status was updated. Open GymOrbit to view details.'
  if (kind === 'renewal' || kind === 'expiry' || kind === 'renewal_request') {
    return 'Check your membership renewal status in GymOrbit.'
  }
  if (kind === 'security') return 'There was a security update to your GymOrbit account.'
  return 'Open your gym workspace for an update.'
}

export async function POST(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== 'Bearer ' + process.env.CRON_SECRET) {
    return fail('Unauthorized', 401)
  }
  const useOneSignal = isOneSignalConfigured()
  const useWebPush = Boolean(
    process.env.VAPID_PRIVATE_KEY && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_SUBJECT,
  )
  if (!useOneSignal && !useWebPush) {
    return fail('Push configuration required', 503)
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
  if (error) return fail('Queue unavailable', 503)

  for (const j of jobs) {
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

    if (p?.enabled && active) {
      // Prefer centralized OneSignal delivery targeting immutable Supabase user_id.
      if (useOneSignal && m?.user_id) {
        const res = await sendOneSignalNotification({
          externalUserIds: [m.user_id],
          title: JOB_TITLES[j.kind] || 'Hinopt GymOrbit',
          body: safeLockScreenBody(j.kind),
          url: process.env.APP_ORIGIN
            ? `${process.env.APP_ORIGIN}/?gym=${j.gym_id}&view=notifications`
            : undefined,
          idempotencyKey: `job-${j.id}`,
        })
        if (res.ok) {
          deliveredViaOneSignal = true
        } else if (!res.skipped) {
          retry = true
        }
      }

      // Avoid duplicate notifications: only fall back to legacy Web Push if OneSignal did not deliver.
      if (!deliveredViaOneSignal && useWebPush) {
        const { data: subs, error: se } = await db
          .from('push_subscriptions')
          .select('*')
          .eq('gym_id', j.gym_id)
          .eq('member_id', j.member_id)
        if (se) continue
        for (const sub of subs) {
          const { data: sent, error: le } = await db
            .from('notification_logs')
            .select('id')
            .eq('job_id', j.id)
            .eq('subscription_id', sub.id)
            .maybeSingle()
          if (le) {
            retry = true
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
              continue
            }
          }
          const logged = await db
            .from('notification_logs')
            .insert({ gym_id: j.gym_id, job_id: j.id, subscription_id: sub.id, outcome })
          if (logged.error) retry = true
        }
      }
    }

    if (!retry) {
      await db.from('notification_jobs').update({ completed_at: new Date().toISOString() }).eq('id', j.id)
    }
  }
  return Response.json({ claimed: jobs.length, provider: useOneSignal ? 'onesignal' : 'webpush' })
}
