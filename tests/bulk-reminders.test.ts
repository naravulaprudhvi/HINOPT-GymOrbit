import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { POST } from '@/app/api/reminders/bulk/route'

const env = parseEnv(readFileSync('.env.local', 'utf8'))
if (env.NEXT_PUBLIC_SUPABASE_URL !== 'http://127.0.0.1:54321') {
  throw new Error('Bulk reminder integration tests must run only against local Supabase')
}
const accounts = JSON.parse(readFileSync('.local/accounts.json', 'utf8'))
const GYM1 = '10000000-0000-4000-8000-000000000001'
const GYM2 = '20000000-0000-4000-8000-000000000002'
const ORIGIN = 'http://127.0.0.1:3100'

const svc = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
})

async function tokenFor(email: string): Promise<string> {
  const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  })
  const { data, error } = await anon.auth.signInWithPassword({ email, password: accounts[email] })
  if (error || !data.session) throw error || new Error('Sign in failed')
  return data.session.access_token
}

function makeReq(body: unknown, opts?: { token?: string; origin?: string }) {
  return new Request(`${ORIGIN}/api/reminders/bulk`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: opts?.origin ?? ORIGIN,
      ...(opts?.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: JSON.stringify(body),
  })
}

describe('/api/reminders/bulk security & functional integration', () => {
  const savedEnv: Record<string, string | undefined> = {}
  const createdJobDedupes: string[] = []
  const createdAuditIds: string[] = []
  let todayLocal = ''

  beforeAll(async () => {
    for (const k of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'APP_ORIGIN']) {
      savedEnv[k] = process.env[k]
    }
    process.env.NEXT_PUBLIC_SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY
    process.env.APP_ORIGIN = ORIGIN

    const { data: gymRow } = await svc.from('gyms').select('timezone').eq('id', GYM1).single()
    todayLocal = new Intl.DateTimeFormat('en-CA', { timeZone: gymRow?.timezone || 'Asia/Kolkata' }).format(new Date())
  })

  afterAll(async () => {
    if (createdJobDedupes.length) {
      await svc.from('notification_jobs').delete().eq('gym_id', GYM1).in('dedupe', createdJobDedupes)
    }
    if (createdAuditIds.length) {
      await svc.from('audit_logs').delete().in('id', createdAuditIds)
    }
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
    vi.restoreAllMocks()
  })

  it('rejects unauthenticated requests with 401', async () => {
    const res = await POST(makeReq({
      gym: GYM1,
      kind: 'renewal',
      memberIds: ['10000000-0000-4000-8000-000000000002'],
    }))
    expect(res.status).toBe(401)
  })

  it('rejects cross-origin requests with 403', async () => {
    const res = await POST(makeReq({}, { origin: 'https://evil.example' }))
    expect(res.status).toBe(403)
  })

  it('rejects trainer payment/combined reminders with 403', async () => {
    const trainerToken = await tokenFor('trainer1@example.test')
    const r1 = await POST(makeReq({ gym: GYM1, kind: 'payment', selectAllEligible: true }, { token: trainerToken }))
    const r2 = await POST(makeReq({ gym: GYM1, kind: 'combined', selectAllEligible: true }, { token: trainerToken }))
    expect(r1.status).toBe(403)
    expect(r2.status).toBe(403)
  })

  it('excludes expired memberships from payment reminders (requires authoritative unpaid status)', async () => {
    const ownerToken = await tokenFor('owner1@example.test')
    const { data: expired } = await svc
      .from('member_directory')
      .select('id')
      .eq('gym_id', GYM1)
      .eq('active', true)
      .eq('membership_status', 'expired')
      .limit(1)
    expect(expired?.length).toBeGreaterThan(0)
    const expiredId = expired![0].id as string

    const res = await POST(makeReq({
      gym: GYM1,
      kind: 'payment',
      memberIds: [expiredId],
    }, { token: ownerToken }))
    expect(res.status).toBe(200)
    const out = await res.json() as { queued: number; skippedIneligible: number; auditRecorded: boolean }
    expect(out.queued).toBe(0)
    expect(out.skippedIneligible).toBe(1)
    expect(out.auditRecorded).toBe(true)

    const { data: audits } = await svc.from('audit_logs').select('id,detail').eq('gym_id', GYM1).eq('action', 'bulk_remind').order('created_at', { ascending: false }).limit(1)
    if (audits?.[0]) createdAuditIds.push(audits[0].id as string)
    expect(() => JSON.parse(String(audits?.[0]?.detail || ''))).not.toThrow()
  })

  it('skips cross-gym members, creates unified dedupe keys, writes audit_logs.detail, and skips duplicate after individual reminder', async () => {
    const staffToken = await tokenFor('staff1@example.test')
    const { data: due } = await svc
      .from('member_directory')
      .select('id,member_code')
      .eq('gym_id', GYM1)
      .eq('active', true)
      .neq('member_code', 'GO-0010')
      .in('membership_status', ['expired', 'expiring'])
      .limit(1)
    const { data: foreign } = await svc
      .from('member_directory')
      .select('id')
      .eq('gym_id', GYM2)
      .limit(1)
    expect(due?.length).toBeGreaterThan(0)
    expect(foreign?.length).toBeGreaterThan(0)
    const dueId = due![0].id as string
    const foreignId = foreign![0].id as string
    const dedupeKey = `manual_renewal/${todayLocal}/${dueId}`

    // Ensure clean slate for today's dedupe key
    await svc.from('notification_jobs').delete().eq('gym_id', GYM1).eq('member_id', dueId).eq('dedupe', dedupeKey)
    createdJobDedupes.push(dedupeKey)

    const first = await POST(makeReq({
      gym: GYM1,
      kind: 'renewal',
      memberIds: [dueId, foreignId],
    }, { token: staffToken }))
    expect(first.status).toBe(200)
    const out1 = await first.json() as { queued: number; skippedIneligible: number; skippedDuplicate: number; auditRecorded: boolean }
    expect(out1.queued).toBe(1)
    expect(out1.skippedIneligible).toBe(1)
    expect(out1.auditRecorded).toBe(true)

    // Repeat same day -> MUST skip as duplicate
    const second = await POST(makeReq({
      gym: GYM1,
      kind: 'renewal',
      memberIds: [dueId],
    }, { token: staffToken }))
    expect(second.status).toBe(200)
    const out2 = await second.json() as { queued: number; skippedDuplicate: number }
    expect(out2.queued).toBe(0)
    expect(out2.skippedDuplicate).toBe(1)

    // Verify notification_jobs row has the exact unified dedupe key
    const { data: job } = await svc
      .from('notification_jobs')
      .select('id,kind,dedupe')
      .eq('gym_id', GYM1)
      .eq('member_id', dueId)
      .eq('dedupe', dedupeKey)
      .maybeSingle()
    expect(job?.kind).toBe('renewal')
    expect(job?.dedupe).toBe(dedupeKey)

    // Verify audit logs created with JSON detail
    const { data: audits } = await svc
      .from('audit_logs')
      .select('id,detail')
      .eq('gym_id', GYM1)
      .eq('action', 'bulk_remind')
      .order('created_at', { ascending: false })
      .limit(2)
    for (const a of audits || []) createdAuditIds.push(a.id as string)
    const parsed = JSON.parse(String(audits?.[0]?.detail || '{}'))
    expect(parsed.kind).toBe('renewal')
  })

  it('supports selectAllEligible across pages without requiring client-side ID arrays', async () => {
    const ownerToken = await tokenFor('owner1@example.test')
    const { data: eligible } = await svc
      .from('member_directory')
      .select('id')
      .eq('gym_id', GYM1)
      .eq('active', true)
      .in('membership_status', ['expired', 'expiring', 'unpaid'])
    const expectedKeys = (eligible || []).map(r => `manual_renewal/${todayLocal}/${r.id}`)
    createdJobDedupes.push(...expectedKeys)

    const res = await POST(makeReq({
      gym: GYM1,
      kind: 'renewal',
      selectAllEligible: true,
      filter: 'all',
    }, { token: ownerToken }))
    expect(res.status).toBe(200)
    const out = await res.json() as { requested: number; eligible: number; queued: number; skippedDuplicate: number; auditRecorded: boolean }
    expect(out.requested).toBe((eligible || []).length)
    expect(out.eligible).toBe((eligible || []).length)
    expect(out.queued + out.skippedDuplicate).toBe((eligible || []).length)
    expect(out.auditRecorded).toBe(true)

    const { data: audits } = await svc.from('audit_logs').select('id').eq('gym_id', GYM1).eq('action', 'bulk_remind').order('created_at', { ascending: false }).limit(1)
    if (audits?.[0]) createdAuditIds.push(audits[0].id as string)
  })

  it('supports previewOnly without mutating notification_jobs or audit_logs and respects search filter', async () => {
    const ownerToken = await tokenFor('owner1@example.test')
    const { data: target } = await svc
      .from('member_directory')
      .select('id,member_code')
      .eq('gym_id', GYM1)
      .eq('active', true)
      .in('membership_status', ['expired', 'expiring', 'unpaid'])
      .limit(1)
    expect(target?.length).toBeGreaterThan(0)
    const code = String(target![0].member_code)
    const id = String(target![0].id)
    const dedupeKey = `manual_renewal/${todayLocal}/${id}`

    // Ensure clean dedupe state for this member
    await svc.from('notification_jobs').delete().eq('gym_id', GYM1).eq('member_id', id).eq('dedupe', dedupeKey)

    const { count: auditBefore } = await svc.from('audit_logs').select('id', { count: 'exact', head: true }).eq('gym_id', GYM1).eq('action', 'bulk_remind')
    const previewRes = await POST(makeReq({
      gym: GYM1,
      kind: 'renewal',
      selectAllEligible: true,
      filter: 'all',
      search: code,
      previewOnly: true,
    }, { token: ownerToken }))
    expect(previewRes.status).toBe(200)
    const preview = await previewRes.json() as { previewOnly: boolean; requested: number; eligible: number; willQueue: number; truncated: boolean; limit: number }
    expect(preview.previewOnly).toBe(true)
    expect(preview.requested).toBe(1)
    expect(preview.eligible).toBe(1)
    expect(preview.willQueue).toBe(1)
    expect(preview.truncated).toBe(false)
    expect(preview.limit).toBe(500)

    const { count: auditAfter } = await svc.from('audit_logs').select('id', { count: 'exact', head: true }).eq('gym_id', GYM1).eq('action', 'bulk_remind')
    expect(auditAfter).toBe(auditBefore)
    const { count: jobsAfter } = await svc.from('notification_jobs').select('id', { count: 'exact', head: true }).eq('gym_id', GYM1).eq('member_id', id).eq('dedupe', dedupeKey)
    expect(jobsAfter).toBe(0)
  })
})
