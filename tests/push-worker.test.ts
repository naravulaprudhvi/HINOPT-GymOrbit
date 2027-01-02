import { describe, expect, it } from 'vitest'
import { androidChannelForKind, drainPushJobs, isNotificationAction, jobDeepLink, safeLockScreenBody } from '@/lib/push-worker'
import { GET, POST } from '@/app/api/jobs/route'

describe('push-worker routing, privacy & action gating', () => {
  it('routes every notification kind to its context-specific screen (never legacy notifications page)', () => {
    const g = '10000000-0000-4000-8000-000000000001'
    const o = 'https://hinopt-gymorbit.vercel.app'
    expect(jobDeepLink('message', g, o)).toBe(`${o}/?gym=${g}&view=messages`)
    expect(jobDeepLink('announcement', g, o)).toBe(`${o}/?gym=${g}&view=messages&focus=announcements`)
    expect(jobDeepLink('closure', g, o)).toBe(`${o}/?gym=${g}&view=messages&focus=announcements`)
    expect(jobDeepLink('renewal', g, o)).toBe(`${o}/?gym=${g}&view=messages&focus=renewals`)
    expect(jobDeepLink('expiry', g, o)).toBe(`${o}/?gym=${g}&view=messages&focus=renewals`)
    expect(jobDeepLink('renewal_request', g, o)).toBe(`${o}/?gym=${g}&view=messages&focus=renewals`)
    expect(jobDeepLink('payment', g, o)).toBe(`${o}/?gym=${g}&view=payments`)
    expect(jobDeepLink('workout', g, o)).toBe(`${o}/?gym=${g}&view=training`)
    expect(jobDeepLink('diet', g, o)).toBe(`${o}/?gym=${g}&view=training`)
    expect(jobDeepLink('attendance', g, o)).toBe(`${o}/?gym=${g}&view=attendance`)
    expect(jobDeepLink('message', g, '')).toBeUndefined()
  })

  it('keeps lock-screen previews privacy-safe with no message text or amounts', () => {
    expect(safeLockScreenBody('message')).not.toMatch(/₹|\$|password/i)
    expect(safeLockScreenBody('payment')).not.toMatch(/₹|\$|upi/i)
    expect(safeLockScreenBody('workout')).toContain('workout')
    expect(safeLockScreenBody('diet')).toContain('nutrition')
  })

  it('triggers immediate after() dispatch only for notification-producing actions', () => {
    expect(isNotificationAction('comm_send_message')).toBe(true)
    expect(isNotificationAction('comm_create_conversation')).toBe(true)
    expect(isNotificationAction('comm_send_renewal_reminder')).toBe(true)
    expect(isNotificationAction('announcement')).toBe(true)
    expect(isNotificationAction('confirm')).toBe(true)
    expect(isNotificationAction('wk_plan_save')).toBe(true)
    expect(isNotificationAction('member')).toBe(false)
    expect(isNotificationAction('att_checkin')).toBe(false)
    expect(isNotificationAction('comm_mark_read')).toBe(false)
  })

  it('enforces CRON_SECRET authentication on both GET and POST /api/jobs', async () => {
    const prev = process.env.CRON_SECRET
    process.env.CRON_SECRET = 'unit-test-cron-secret'
    try {
      const badPost = await POST(new Request('http://127.0.0.1/api/jobs', { method: 'POST' }))
      const badGet = await GET(new Request('http://127.0.0.1/api/jobs', { method: 'GET', headers: { authorization: 'Bearer wrong' } }))
      expect(badPost.status).toBe(401)
      expect(badGet.status).toBe(401)
    } finally {
      process.env.CRON_SECRET = prev
    }
  })

  it('drains multiple batches beyond 12 jobs and stops cleanly on partial batch or error', async () => {
    const batches = [12, 12, 6]
    let calls = 0
    const res = await drainPushJobs({
      maxBatches: 10,
      step: async () => ({ ok: true, status: 200, claimed: batches[calls++] ?? 0, provider: 'onesignal' }),
    })
    expect(res.ok).toBe(true)
    expect(res.claimed).toBe(30)
    expect(calls).toBe(3)

    let cappedCalls = 0
    const capped = await drainPushJobs({
      maxBatches: 2,
      step: async () => { cappedCalls++; return { ok: true, status: 200, claimed: 12, provider: 'onesignal' } },
    })
    expect(capped.claimed).toBe(24)
    expect(cappedCalls).toBe(2)

    let failCalls = 0
    const failed = await drainPushJobs({
      maxBatches: 5,
      step: async () => {
        failCalls++
        if (failCalls === 2) return { ok: false, status: 503, claimed: 0, provider: 'onesignal', error: 'Queue unavailable' }
        return { ok: true, status: 200, claimed: 12, provider: 'onesignal' }
      },
    })
    expect(failed.ok).toBe(false)
    expect(failed.claimed).toBe(12)
    expect(failCalls).toBe(2)
  })

  it('maps notification kinds to categorized Android notification channels', () => {
    expect(androidChannelForKind('message')).toBe('go_messages')
    expect(androidChannelForKind('renewal')).toBe('go_renewals')
    expect(androidChannelForKind('expiry')).toBe('go_renewals')
    expect(androidChannelForKind('renewal_request')).toBe('go_renewals')
    expect(androidChannelForKind('announcement')).toBe('go_announcements')
    expect(androidChannelForKind('closure')).toBe('go_announcements')
    expect(androidChannelForKind('payment')).toBe('go_payments')
    expect(androidChannelForKind('workout')).toBe('go_training')
    expect(androidChannelForKind('diet')).toBe('go_training')
    expect(androidChannelForKind('attendance')).toBe('go_attendance')
    expect(androidChannelForKind('security')).toBe('go_system')
  })
})
