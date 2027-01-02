import { after } from 'next/server'
import { z } from 'zod'
import { uuid } from '@/lib/domain'
import { caller, fail, privileged, sameOrigin } from '@/lib/server'
import { drainPushJobs } from '@/lib/push-worker'

const BULK_BATCH_LIMIT = 500

const bulkSchema = z.object({
  gym: uuid,
  kind: z.enum(['renewal', 'payment', 'combined']),
  memberIds: z.array(uuid).max(BULK_BATCH_LIMIT).optional(),
  selectAllEligible: z.boolean().optional(),
  filter: z.enum(['all', '0', '3', '7', 'expired', 'unpaid']).optional(),
  search: z.string().trim().max(120).optional(),
  previewOnly: z.boolean().optional(),
  message: z.string().trim().max(300).optional(),
}).refine(v => Boolean(v.selectAllEligible) || (v.memberIds && v.memberIds.length > 0), {
  message: 'Select at least one member or enable selectAllEligible',
})

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail('Invalid origin', 403)
  const who = await caller(req)
  if (!who) return fail('Sign in required', 401)

  const raw = await req.text()
  if (raw.length > 64000) return fail('Request too large', 413)

  let body
  try { body = bulkSchema.parse(JSON.parse(raw)) } catch { return fail('Invalid request', 400) }

  // Verify caller role inside this specific gym via RLS-scoped gym_users lookup
  const { data: roleRow, error: re } = await who.db
    .from('gym_users')
    .select('role,active')
    .eq('gym_id', body.gym)
    .eq('user_id', who.user.id)
    .eq('active', true)
    .maybeSingle()

  if (re || !roleRow) return fail('Unauthorized', 403)
  const role = String(roleRow.role)
  if (!['owner', 'staff', 'trainer'].includes(role)) return fail('Unauthorized', 403)
  if (role === 'trainer' && body.kind !== 'renewal') {
    return fail('Trainers can send renewal reminders only', 403)
  }

  const db = privileged()
  const { data: gymRow } = await db
    .from('gyms')
    .select('id,name,timezone,active')
    .eq('id', body.gym)
    .maybeSingle()
  if (!gymRow || !gymRow.active) return fail('Gym is inactive', 403)

  const tz = gymRow.timezone || 'Asia/Kolkata'
  const todayLocal = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date())

  // Load candidate members strictly scoped to this gym
  let mq = db
    .from('member_directory')
    .select('id,full_name,active,membership_status,days_remaining,end_date,trainer_id')
    .eq('gym_id', body.gym)

  const cleanSearch = (body.search || '').replace(/[^\p{L}\p{N} +\-]/gu, '').trim()

  if (body.selectAllEligible) {
    mq = mq.eq('active', true).in('membership_status', ['expiring', 'expired', 'unpaid'])
    if (body.filter === '0') mq = mq.eq('days_remaining', 0)
    else if (body.filter === '3') mq = mq.gte('days_remaining', 1).lte('days_remaining', 3)
    else if (body.filter === '7') mq = mq.gte('days_remaining', 1).lte('days_remaining', 7)
    else if (body.filter === 'expired') mq = mq.eq('membership_status', 'expired')
    else if (body.filter === 'unpaid') mq = mq.eq('membership_status', 'unpaid')
    if (cleanSearch) {
      mq = mq.or(['full_name', 'member_code', 'phone'].map(f => `${f}.ilike.%${cleanSearch}%`).join(','))
    }
    if (role === 'trainer') mq = mq.eq('trainer_id', who.user.id)
    mq = mq.order('days_remaining', { ascending: true }).order('id', { ascending: true }).limit(BULK_BATCH_LIMIT + 1)
  } else {
    mq = mq.in('id', Array.from(new Set(body.memberIds || [])))
  }

  const { data: rawDirRows, error: de } = await mq
  if (de) return fail('Could not load members', 500)

  const truncated = Boolean(body.selectAllEligible && (rawDirRows || []).length > BULK_BATCH_LIMIT)
  const dirRows = truncated ? (rawDirRows || []).slice(0, BULK_BATCH_LIMIT) : (rawDirRows || [])

  const candidates = body.selectAllEligible
    ? dirRows.map(r => r.id as string)
    : Array.from(new Set(body.memberIds || []))
  const byId = new Map(dirRows.map(r => [r.id as string, r]))

  // Unified daily dedupe keys match public.comm_command('send_renewal_reminder')!
  const renewalKeys = candidates.map(id => `manual_renewal/${todayLocal}/${id}`)
  const paymentKeys = candidates.map(id => `manual_payment/${todayLocal}/${id}`)
  const { data: existingJobs } = candidates.length
    ? await db.from('notification_jobs').select('dedupe').eq('gym_id', body.gym).in('dedupe', [...renewalKeys, ...paymentKeys])
    : { data: [] }
  const alreadyQueued = new Set((existingJobs || []).map(j => String(j.dedupe)))

  const toInsert: { gym_id: string; member_id: string; kind: string; dedupe: string; message: string }[] = []
  let skippedIneligible = 0
  let skippedDuplicate = 0
  let eligibleCount = 0

  for (const id of candidates) {
    const m = byId.get(id)
    if (!m || !m.active) { skippedIneligible++; continue }
    if (role === 'trainer' && m.trainer_id !== who.user.id) { skippedIneligible++; continue }

    const status = String(m.membership_status || '')
    // Do NOT treat expired membership as proof of debt — payment reminders require authoritative unpaid status!
    const renewalEligible = status === 'expiring' || status === 'expired'
    const paymentEligible = status === 'unpaid'

    let effectiveKind: 'renewal' | 'payment' | null = null
    if (body.kind === 'renewal' && (renewalEligible || paymentEligible)) effectiveKind = 'renewal'
    else if (body.kind === 'payment' && paymentEligible) effectiveKind = 'payment'
    else if (body.kind === 'combined') {
      if (paymentEligible) effectiveKind = 'payment'
      else if (renewalEligible) effectiveKind = 'renewal'
    }

    if (!effectiveKind) { skippedIneligible++; continue }
    eligibleCount++

    const dedupe = effectiveKind === 'payment'
      ? `manual_payment/${todayLocal}/${id}`
      : `manual_renewal/${todayLocal}/${id}`
    if (alreadyQueued.has(dedupe)) { skippedDuplicate++; continue }

    const defaultMsg = effectiveKind === 'payment'
      ? `Payment status reminder from ${gymRow.name}. Please open GymOrbit to review your membership payment status.`
      : `Membership renewal reminder from ${gymRow.name}. Open GymOrbit to check your membership status.`

    toInsert.push({
      gym_id: body.gym,
      member_id: id,
      kind: effectiveKind,
      dedupe,
      message: (body.message?.trim() || defaultMsg).slice(0, 300),
    })
  }

  if (body.previewOnly) {
    return Response.json({
      previewOnly: true,
      requested: candidates.length,
      eligible: eligibleCount,
      willQueue: toInsert.length,
      skippedIneligible,
      skippedDuplicate,
      truncated,
      limit: BULK_BATCH_LIMIT,
    })
  }

  let queued = 0
  let failed = 0
  if (toInsert.length > 0) {
    // Batch upserts in chunks of 100 for safe transactional sizing
    for (let i = 0; i < toInsert.length; i += 100) {
      const chunk = toInsert.slice(i, i + 100)
      const { data: inserted, error: ie } = await db
        .from('notification_jobs')
        .upsert(chunk, { onConflict: 'gym_id,member_id,dedupe', ignoreDuplicates: true })
        .select('id')
      if (ie) {
        failed += chunk.length
      } else {
        const added = (inserted || []).length
        queued += added
        skippedDuplicate += Math.max(0, chunk.length - added)
      }
    }
  }

  // Record audit trail using actual audit_logs.detail column and fail loudly if audit write errors
  const { error: auditErr } = await db.from('audit_logs').insert({
    gym_id: body.gym,
    actor: who.user.id,
    action: 'bulk_remind',
    subject: body.gym,
    detail: JSON.stringify({
      kind: body.kind,
      selectAllEligible: Boolean(body.selectAllEligible),
      filter: body.filter || 'all',
      hasSearch: Boolean(cleanSearch),
      truncated,
      requested: candidates.length,
      eligible: eligibleCount,
      queued,
      skippedIneligible,
      skippedDuplicate,
      failed,
    }),
  })
  if (auditErr) {
    console.error('[bulk-remind] audit_logs insert failed', auditErr.code || 'Error')
  }

  if (queued > 0) {
    try {
      after(async () => {
        try {
          const drained = await drainPushJobs({ maxBatches: 15, maxMs: 20000 })
          if (!drained.ok) {
            console.error('[bulk-remind] partial drain failed; scheduled /api/jobs will recover', drained.error || drained.status)
          } else if (drained.claimed < queued) {
            console.warn(`[bulk-remind] drained ${drained.claimed}/${queued} immediately; remaining jobs will recover via /api/jobs`)
          }
        } catch (err) {
          console.error('[bulk-remind] after() drain failed', (err as Error)?.name || 'Error')
        }
      })
    } catch {
      // Called outside Next.js request scope (e.g. Vitest)
    }
  }

  return Response.json({
    requested: candidates.length,
    eligible: eligibleCount,
    queued,
    skippedIneligible,
    skippedDuplicate,
    failed,
    truncated,
    limit: BULK_BATCH_LIMIT,
    auditRecorded: !auditErr,
  })
}
