import {z} from 'zod'
import type {SupabaseClient} from '@supabase/supabase-js'
import {caller,fail,privileged,sameOrigin} from '@/lib/server'
import {uuid} from '@/lib/domain'
import {isSimulatorAllowed,MockWhatsAppProvider} from '@/lib/whatsapp-provider'
import {buildAssistantReply,buildExpiryReminderText} from '@/lib/whatsapp-assistant'

const postSchema = z.discriminatedUnion('action', [
  z.object({
    gym: uuid,
    action: z.literal('send'),
    member: uuid,
    text: z.string().trim().min(1).max(1000),
    simulateFailure: z.boolean().optional()
  }),
  z.object({
    gym: uuid,
    action: z.literal('remind'),
    member: uuid,
    simulateFailure: z.boolean().optional()
  }),
  z.object({
    gym: uuid,
    action: z.literal('bulk_remind'),
    bucket: z.enum(['all', '7', '3', '0', 'expired']).default('all'),
    simulateFailure: z.boolean().optional()
  }),
  z.object({
    gym: uuid,
    action: z.literal('retry'),
    messageId: uuid,
    simulateFailure: z.boolean().optional()
  }),
  z.object({
    gym: uuid,
    action: z.literal('reset'),
    member: uuid
  })
])

async function resolveAccess(db: SupabaseClient, userId: string, gymId: string) {
  const [{data: roleRow}, {data: gymRow}] = await Promise.all([
    db.from('gym_users').select('role,active').eq('gym_id', gymId).eq('user_id', userId).eq('active', true).maybeSingle(),
    db.from('gyms').select('id,name,active,is_demo').eq('id', gymId).maybeSingle()
  ])
  if (!roleRow || !gymRow || !gymRow.active) return null
  if (!['owner', 'staff', 'member'].includes(roleRow.role)) return null
  return {role: roleRow.role as 'owner' | 'staff' | 'member', gym: gymRow}
}

export async function GET(req: Request) {
  if (!isSimulatorAllowed()) return fail('WhatsApp simulator is disabled', 403)
  const who = await caller(req)
  if (!who) return fail('Sign in required', 401)
  const params = new URL(req.url).searchParams
  const gymId = params.get('gym') || ''
  if (!uuid.safeParse(gymId).success) return fail('Invalid gym', 400)
  const [access, ownMemberRes, membersRes] = await Promise.all([
    resolveAccess(who.db, who.user.id, gymId),
    who.db.from('members').select('id').eq('gym_id', gymId).eq('user_id', who.user.id).maybeSingle(),
    who.db
      .from('member_directory')
      .select('id,full_name,member_code,phone,membership_status,days_remaining,end_date,plan_name,plan_id,trainer_id')
      .eq('gym_id', gymId)
      .order('full_name')
      .limit(200)
  ])
  if (!access) return fail('Unauthorized', 403)
  if (!access.gym.is_demo && process.env.ALLOW_NON_DEMO_SIMULATOR !== 'true') {
    return fail('Simulator is restricted to demonstration gyms', 403)
  }

  let memberId = params.get('member') || ''
  if (access.role === 'member') {
    if (!ownMemberRes.data) return fail('Member record unavailable', 404)
    memberId = ownMemberRes.data.id
  } else if (memberId && !uuid.safeParse(memberId).success) {
    return fail('Invalid member', 400)
  }

  const {data: members, error: mErr} = membersRes
  if (mErr) return fail('Could not load members', 400)

  const selected = memberId ? members.find(m => m.id === memberId) : members[0]
  const messages = selected
    ? (await who.db
        .from('whatsapp_sim_messages')
        .select('*')
        .eq('gym_id', gymId)
        .eq('member_id', selected.id)
        .order('created_at', {ascending: true})
        .limit(150)).data || []
    : []

  return Response.json(
    {
      provider: 'mock',
      simulated: true,
      gym: access.gym,
      role: access.role,
      members,
      selectedMemberId: selected?.id || null,
      messages
    },
    {headers: {'Cache-Control': 'private, no-store'}}
  )
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail('Invalid origin', 403)
  if (!isSimulatorAllowed()) return fail('WhatsApp simulator is disabled', 403)
  const who = await caller(req)
  if (!who) return fail('Sign in required', 401)
  const parsed = postSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail('Invalid simulator request', 400)
  const body = parsed.data

  const access = await resolveAccess(who.db, who.user.id, body.gym)
  if (!access) return fail('Unauthorized', 403)
  if (!access.gym.is_demo && process.env.ALLOW_NON_DEMO_SIMULATOR !== 'true') {
    return fail('Simulator is restricted to demonstration gyms', 403)
  }

  const adminDb = privileged()
  const mock = new MockWhatsAppProvider(adminDb)
  const isDesk = access.role === 'owner' || access.role === 'staff'

  if (body.action === 'reset') {
    if (!isDesk) return fail('Staff or owner access required to reset conversations', 403)
    const {error} = await adminDb.from('whatsapp_sim_messages').delete().eq('gym_id', body.gym).eq('member_id', body.member)
    if (error) return fail('Could not reset conversation', 400)
    return Response.json({reset: true})
  }

  if (body.action === 'retry') {
    const {data: existing} = await who.db.from('whatsapp_sim_messages').select('id').eq('gym_id', body.gym).eq('id', body.messageId).maybeSingle()
    if (!existing) return fail('Message unavailable', 404)
    const updated = await mock.retry(body.gym, body.messageId, isDesk && body.simulateFailure === true)
    return Response.json({message: updated})
  }

  if (body.action === 'remind') {
    if (!isDesk) return fail('Staff or owner access required', 403)
    const [{data: member}, {data: plans}] = await Promise.all([
      who.db.from('member_directory').select('id,full_name,plan_id,days_remaining,membership_status').eq('gym_id', body.gym).eq('id', body.member).maybeSingle(),
      who.db.from('plans').select('id,price').eq('gym_id', body.gym)
    ])
    if (!member) return fail('Member unavailable', 404)
    const price = Number(plans?.find(p => p.id === member.plan_id)?.price || 0)
    const text = buildExpiryReminderText(member.full_name, access.gym.name, member.days_remaining, price, member.membership_status)
    const failed = body.simulateFailure === true
    const msg = await mock.persist({
      gym_id: body.gym,
      member_id: member.id,
      direction: 'outbound',
      sender_label: access.gym.name + ' (Simulated)',
      body: text,
      message_type: 'reminder',
      delivery_status: failed ? 'failed' : 'delivered',
      error_message: failed ? 'Simulated delivery failure. Click Retry to resend.' : null,
      metadata: {
        bucket: member.days_remaining !== null && member.days_remaining < 0 ? 'expired' : String(member.days_remaining ?? 'custom'),
        buttons: [{id: 'renew', label: 'Renew Now'}, {id: 'membership', label: 'My Membership'}]
      }
    })
    return Response.json({message: msg})
  }

  if (body.action === 'bulk_remind') {
    if (!isDesk) return fail('Staff or owner access required', 403)
    let q = who.db.from('member_directory').select('id,full_name,plan_id,days_remaining,membership_status').eq('gym_id', body.gym).in('membership_status', ['expiring', 'expired'])
    if (body.bucket === 'expired') q = q.eq('membership_status', 'expired')
    else if (['7', '3', '0'].includes(body.bucket)) q = q.eq('days_remaining', Number(body.bucket))
    const [{data: targets}, {data: plans}] = await Promise.all([q.limit(50), who.db.from('plans').select('id,price').eq('gym_id', body.gym)])
    if (!targets?.length) return Response.json({sent: 0, skipped: 0, failed: 0})
    const startOfDay = new Date().toISOString().slice(0, 10) + 'T00:00:00Z'
    const {data: sentToday} = await who.db
      .from('whatsapp_sim_messages')
      .select('member_id')
      .eq('gym_id', body.gym)
      .eq('message_type', 'reminder')
      .gte('created_at', startOfDay)
    const already = new Set((sentToday || []).map(x => x.member_id))
    let sent = 0, skipped = 0, failed = 0
    for (const m of targets) {
      if (already.has(m.id)) {
        skipped++
        continue
      }
      const price = Number(plans?.find(p => p.id === m.plan_id)?.price || 0)
      const failNow = body.simulateFailure === true && sent === 0 && failed === 0
      await mock.persist({
        gym_id: body.gym,
        member_id: m.id,
        direction: 'outbound',
        sender_label: access.gym.name + ' (Simulated)',
        body: buildExpiryReminderText(m.full_name, access.gym.name, m.days_remaining, price, m.membership_status),
        message_type: 'reminder',
        delivery_status: failNow ? 'failed' : 'delivered',
        error_message: failNow ? 'Simulated delivery failure. Click Retry to resend.' : null,
        metadata: {buttons: [{id: 'renew', label: 'Renew Now'}, {id: 'membership', label: 'My Membership'}]}
      })
      if (failNow) failed++
      else sent++
    }
    return Response.json({sent, skipped, failed})
  }

  // action === 'send'
  const {data: member} = await who.db.from('members').select('id,user_id,full_name').eq('gym_id', body.gym).eq('id', body.member).maybeSingle()
  if (!member) return fail('Member unavailable', 404)
  if (access.role === 'member' && member.user_id !== who.user.id) return fail('Cannot impersonate another member', 403)

  const inbound = await mock.persist({
    gym_id: body.gym,
    member_id: member.id,
    direction: 'inbound',
    sender_label: member.full_name,
    body: body.text,
    message_type: 'text',
    delivery_status: 'read'
  })

  const {data: userGymsRaw} = await who.db.from('gym_users').select('gym_id,gyms(id,name,is_demo)').eq('user_id', who.user.id).eq('active', true)
  const userGyms = (userGymsRaw || [])
    .map(r => r.gyms as unknown as {id: string; name: string; is_demo: boolean} | null)
    .filter((g): g is {id: string; name: string; is_demo: boolean} => Boolean(g && g.is_demo))
    .map(({id, name}) => ({id, name}))

  const reply = await buildAssistantReply({
    db: who.db,
    gymId: body.gym,
    memberId: member.id,
    input: body.text,
    userGyms,
    canRequestPayment: true
  })

  const failReply = isDesk && body.simulateFailure === true
  const outbound = await mock.persist({
    gym_id: body.gym,
    member_id: member.id,
    direction: 'outbound',
    sender_label: access.gym.name + ' Assistant (Simulated)',
    body: reply.body,
    message_type: reply.message_type,
    metadata: reply.metadata,
    delivery_status: failReply ? 'failed' : 'delivered',
    error_message: failReply ? 'Simulated delivery failure. Click Retry to resend.' : null
  })

  return Response.json({inbound, outbound, switchGymId: reply.metadata.switch_gym_id || null})
}
