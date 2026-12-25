import {randomUUID} from 'node:crypto'
import type {SupabaseClient} from '@supabase/supabase-js'
import {money} from './domain'

export interface AssistantButton {
  id: string
  label: string
}

export interface AssistantReply {
  body: string
  message_type: 'text' | 'interactive' | 'receipt' | 'payment_request' | 'system'
  metadata: {
    buttons?: AssistantButton[]
    receipt_id?: string
    receipt_no?: string
    receipt_demo?: boolean
    payment_id?: string
    payment_status?: string
    amount?: number
    plan_name?: string
    switch_gym_id?: string
    gyms?: {id: string; name: string}[]
  }
}

const MENU_BUTTONS: AssistantButton[] = [
  {id: 'membership', label: 'My Membership'},
  {id: 'expiry', label: 'Expiry Date'},
  {id: 'plans', label: 'View Plans'},
  {id: 'renew', label: 'Renew Now'},
  {id: 'payments', label: 'Payment Status'},
  {id: 'receipts', label: 'Receipts'},
  {id: 'attendance', label: 'Attendance'},
  {id: 'workout', label: 'Workout Plan'},
  {id: 'diet', label: 'Diet Plan'},
  {id: 'trainer', label: 'My Trainer'},
  {id: 'contact', label: 'Gym Contact'},
  {id: 'switch', label: 'Switch Gym'}
]

function normalizeCommand(raw: string): string {
  const text = raw.trim()
  if (text.startsWith('request/') || text.startsWith('plan/') || text.startsWith('gym/')) return text
  const lower = text.toLowerCase()
  const aliases: [RegExp, string][] = [
    [/^(hi|hello|hey|start|menu|help|namaskaram|namaste|నమస్కారం|సహాయం|sahayam|మెనూ)$/, 'menu'],
    [/^(link|account|linking)$/, 'link'],
    [/^(membership|my membership|status|sabyatvam|సభ్యత్వం)$/, 'membership'],
    [/^(expiry|expire|end date|valid|validity|gaduvu|గడువు)$/, 'expiry'],
    [/^(plans|plan|prices|pricing|packages|planlu|ప్లాన్లు)$/, 'plans'],
    [/^(renew|renewal|renew membership|kotta|పునరుద్ధరణ)$/, 'renew'],
    [/^(payment|payments|fees|fee|payment status|dabbu|చెల్లింపు)$/, 'payments'],
    [/^(receipt|receipts|bill|invoice|download receipt|raseedu|రసీదు)$/, 'receipts'],
    [/^(attendance|check-?in|history|hajari|హాజరు)$/, 'attendance'],
    [/^(workout|exercise|training|vyayamam|వ్యాయామం)$/, 'workout'],
    [/^(diet|food|meal|aaharam|ఆహారం)$/, 'diet'],
    [/^(trainer|coach|shikshakudu|శిక్షకుడు)$/, 'trainer'],
    [/^(contact|phone|address|support|samparkinchu|సంప్రదించండి)$/, 'contact'],
    [/^(switch|switch gym|gyms|change gym|మార్చు)$/, 'switch']
  ]
  for (const [re, cmd] of aliases) {
    if (re.test(lower)) return cmd
  }
  return lower
}

export function buildExpiryReminderText(memberName: string, gymName: string, daysRemaining: number | null, renewalPrice: number, membershipStatus?: string): string {
  if (membershipStatus === 'unpaid' || daysRemaining === null) {
    return `Hi ${memberName}, you do not currently have an active membership plan at ${gymName}. Reply "View Plans" to explore available plans and request activation.`
  }
  const status =
    daysRemaining < 0
      ? `expired ${Math.abs(daysRemaining)} day${Math.abs(daysRemaining) === 1 ? '' : 's'} ago`
      : daysRemaining === 0
        ? 'expires today'
        : `expires in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`
  const priceLine = renewalPrice > 0 ? ` Renewal amount: ${money(renewalPrice)}.` : ''
  return `Hi ${memberName}, your membership at ${gymName} ${status}.${priceLine} Reply "Renew Now" to select a plan and request renewal.`
}

/**
 * Shared real-backend assistant router. Always reads/mutates through the caller's
 * authorized Supabase JWT client (or verified member-scoped client).
 * Never auto-confirms payments — renewal requests always enter 'pending'.
 */
export async function buildAssistantReply(opts: {
  db: SupabaseClient
  gymId: string
  memberId: string
  input: string
  userGyms?: {id: string; name: string}[]
  canRequestPayment: boolean
}): Promise<AssistantReply> {
  const {db, gymId, memberId, input, userGyms = [], canRequestPayment} = opts
  const cmd = normalizeCommand(input)

  const [{data: gym}, {data: member}] = await Promise.all([
    db.from('gyms').select('id,name,phone,address,timezone,upi_id,is_demo,whatsapp_enabled').eq('id', gymId).single(),
    db.from('member_directory').select('id,full_name,member_code,membership_status,plan_name,plan_id,start_date,end_date,days_remaining,trainer_id').eq('gym_id', gymId).eq('id', memberId).single()
  ])
  if (!gym || !member) {
    return {
      body: 'Your membership record could not be loaded for this gym.',
      message_type: 'system',
      metadata: {buttons: MENU_BUTTONS.slice(0, 4)}
    }
  }

  if (cmd === 'menu') {
    return {
      body: `Namaskaram ${member.full_name}! Welcome to ${gym.name} (${gym.is_demo ? 'Demo Assistant' : 'Assistant'}). Select a service below or type a command (English or Telugu like "సభ్యత్వం", "రసీదు", "వ్యాయామం").`,
      message_type: 'interactive',
      metadata: {buttons: MENU_BUTTONS}
    }
  }

  if (cmd === 'link') {
    return {
      body: `Your member profile ${member.full_name} (${member.member_code}) is linked to ${gym.name} in this simulation. For real Meta WhatsApp Cloud API activation, members link using a 5-minute one-time code from Profile → Link WhatsApp.`,
      message_type: 'text',
      metadata: {buttons: [{id: 'membership', label: 'My Membership'}, {id: 'menu', label: 'Main Menu'}]}
    }
  }

  if (cmd === 'membership') {
    const days = member.days_remaining === null ? 'No paid term' : member.days_remaining < 0 ? `Expired ${Math.abs(member.days_remaining)} day(s) ago` : `${member.days_remaining} day(s) remaining`
    return {
      body: `${member.full_name} (${member.member_code})\nStatus: ${member.membership_status.toUpperCase()}\nPlan: ${member.plan_name || 'None'}\nValidity: ${member.start_date || '—'} to ${member.end_date || '—'}\n${days}`,
      message_type: 'interactive',
      metadata: {buttons: [{id: 'renew', label: 'Renew Now'}, {id: 'receipts', label: 'Receipts'}, {id: 'menu', label: 'Main Menu'}]}
    }
  }

  if (cmd === 'expiry') {
    const detail = member.end_date
      ? `Your membership at ${gym.name} is valid through ${member.end_date} (${member.days_remaining !== null && member.days_remaining < 0 ? `expired ${Math.abs(member.days_remaining)} day(s) ago` : `${member.days_remaining ?? 0} day(s) left`}).`
      : `You currently have no active membership end date at ${gym.name}.`
    return {
      body: detail,
      message_type: 'interactive',
      metadata: {buttons: [{id: 'renew', label: 'Renew Now'}, {id: 'plans', label: 'View Plans'}, {id: 'menu', label: 'Main Menu'}]}
    }
  }

  if (cmd === 'plans' || cmd === 'renew') {
    const {data: plans} = await db.from('plans').select('id,name,duration_days,price,description').eq('gym_id', gymId).eq('active', true).order('price')
    if (!plans?.length) {
      return {
        body: 'No active membership plans are currently configured. Please contact reception.',
        message_type: 'text',
        metadata: {buttons: [{id: 'contact', label: 'Gym Contact'}, {id: 'menu', label: 'Main Menu'}]}
      }
    }
    const list = plans.map(p => `• ${p.name} — ${money(Number(p.price))} (${p.duration_days} days)`).join('\n')
    const buttons = cmd === 'renew'
      ? [...plans.slice(0, 8).map(p => ({id: 'plan/' + p.id, label: `Select ${p.name} (${money(Number(p.price))})`})), {id: 'menu', label: 'Main Menu'}]
      : [{id: 'renew', label: 'Renew Now'}, {id: 'menu', label: 'Main Menu'}]
    return {
      body: `${cmd === 'renew' ? 'Choose a plan to start a renewal request:' : `Available plans at ${gym.name}:`}\n${list}`,
      message_type: 'interactive',
      metadata: {buttons}
    }
  }

  if (cmd.startsWith('plan/')) {
    const planId = cmd.slice(5)
    const {data: plan} = await db.from('plans').select('id,name,duration_days,price').eq('gym_id', gymId).eq('id', planId).eq('active', true).maybeSingle()
    if (!plan) return {body: 'That plan is no longer available. Please choose another plan.', message_type: 'text', metadata: {buttons: [{id: 'renew', label: 'Renew Now'}]}}
    return {
      body: `Confirm renewal request for ${plan.name} (${money(Number(plan.price))} · ${plan.duration_days} days)?\nYour payment stays PENDING until reception independently verifies payment.`,
      message_type: 'interactive',
      metadata: {
        buttons: [
          {id: 'request/' + plan.id, label: 'Submit Cash Request'},
          {id: 'menu', label: 'Cancel / Menu'}
        ]
      }
    }
  }

  if (cmd.startsWith('request/')) {
    const planId = cmd.slice(8)
    if (!canRequestPayment) {
      return {
        body: 'To create a real payment request, sign in as this member or use reception Record Payment.',
        message_type: 'system',
        metadata: {buttons: [{id: 'payments', label: 'Payment Status'}, {id: 'menu', label: 'Main Menu'}]}
      }
    }
    const {data: plan} = await db.from('plans').select('id,name,price').eq('gym_id', gymId).eq('id', planId).eq('active', true).maybeSingle()
    if (!plan) return {body: 'Selected plan is unavailable.', message_type: 'text', metadata: {buttons: [{id: 'renew', label: 'Renew Now'}]}}
    const {data: paymentId, error} = await db.rpc('gym_command', {
      g: gymId,
      action: 'request',
      p: {member: memberId, plan: plan.id, mode: 'cash', key: randomUUID()}
    })
    if (error) {
      return {
        body: `Could not submit renewal request: ${error.message}`,
        message_type: 'system',
        metadata: {buttons: [{id: 'membership', label: 'My Membership'}, {id: 'menu', label: 'Main Menu'}]}
      }
    }
    return {
      body: `Renewal request submitted for ${plan.name} (${money(Number(plan.price))}).\nStatus: PENDING VERIFICATION.\nAn authorized receptionist must verify cash/UPI receipt before membership extends.`,
      message_type: 'payment_request',
      metadata: {
        payment_id: String(paymentId),
        payment_status: 'pending',
        amount: Number(plan.price),
        plan_name: plan.name,
        buttons: [{id: 'payments', label: 'Check Status'}, {id: 'menu', label: 'Main Menu'}]
      }
    }
  }

  if (cmd === 'payments') {
    const {data: pays} = await db.from('payments').select('id,plan_name,amount,payment_mode,status,created_at').eq('gym_id', gymId).eq('member_id', memberId).order('created_at', {ascending: false}).limit(5)
    if (!pays?.length) {
      return {body: 'No payment records found yet.', message_type: 'text', metadata: {buttons: [{id: 'renew', label: 'Renew Now'}, {id: 'menu', label: 'Main Menu'}]}}
    }
    const lines = pays.map(p => `• ${p.created_at.slice(0, 10)} · ${p.plan_name} · ${money(Number(p.amount))} (${p.payment_mode.toUpperCase()}) — ${p.status.toUpperCase()}`).join('\n')
    return {
      body: `Recent payments:\n${lines}`,
      message_type: 'interactive',
      metadata: {buttons: [{id: 'receipts', label: 'Receipts'}, {id: 'renew', label: 'Renew Now'}, {id: 'menu', label: 'Main Menu'}]}
    }
  }

  if (cmd === 'receipts') {
    const {data: recs} = await db.from('receipts').select('id,receipt_no,is_demo,snapshot,created_at').eq('gym_id', gymId).eq('member_id', memberId).order('created_at', {ascending: false}).limit(1)
    const latest = recs?.[0]
    if (!latest) {
      return {body: 'No confirmed receipts available yet. Receipts appear after payment verification.', message_type: 'text', metadata: {buttons: [{id: 'payments', label: 'Payment Status'}, {id: 'menu', label: 'Main Menu'}]}}
    }
    const snap = latest.snapshot as {amount?: number; plan?: string; end?: string; demo?: boolean}
    const isDemo = Boolean(latest.is_demo || snap.demo || gym.is_demo)
    return {
      body: `${isDemo ? '[DEMO RECEIPT] ' : ''}Receipt ${latest.receipt_no}\nPlan: ${snap.plan || '—'}\nAmount: ${money(Number(snap.amount || 0))}\nValid through: ${snap.end || '—'}`,
      message_type: 'receipt',
      metadata: {
        receipt_id: latest.id,
        receipt_no: latest.receipt_no,
        receipt_demo: isDemo,
        amount: Number(snap.amount || 0),
        plan_name: snap.plan,
        buttons: [{id: 'membership', label: 'My Membership'}, {id: 'menu', label: 'Main Menu'}]
      }
    }
  }

  if (cmd === 'attendance') {
    const {data: rows, count} = await db.from('attendance').select('attendance_date,check_in_method', {count: 'exact'}).eq('gym_id', gymId).eq('member_id', memberId).order('attendance_date', {ascending: false}).limit(5)
    if (!rows?.length) {
      return {body: 'No attendance check-ins recorded yet.', message_type: 'text', metadata: {buttons: [{id: 'menu', label: 'Main Menu'}]}}
    }
    const list = rows.map(r => `• ${r.attendance_date} (${r.check_in_method})`).join('\n')
    return {
      body: `Total check-ins: ${count ?? rows.length}\nLatest:\n${list}`,
      message_type: 'text',
      metadata: {buttons: [{id: 'workout', label: 'Workout Plan'}, {id: 'menu', label: 'Main Menu'}]}
    }
  }

  if (cmd === 'workout') {
    const {data: wp} = await db.from('workout_plans').select('title,goal,experience_level,content,feedback,updated_at').eq('gym_id', gymId).eq('member_id', memberId).eq('status', 'active').maybeSingle()
    if (!wp) return {body: 'No workout schedule assigned yet. Ask your trainer to assign one.', message_type: 'text', metadata: {buttons: [{id: 'trainer', label: 'My Trainer'}, {id: 'menu', label: 'Main Menu'}]}}
    const items = (wp.content as Record<string, unknown>[]).slice(0, 7).map(e => {
      if (Array.isArray(e.exercises)) {
        if (e.rest_day) return `• ${e.day}: Rest (${e.focus || 'Recovery'})`
        const exNames = (e.exercises as {name?: string; sets?: string; reps?: string}[]).map(x => `${x.name || ''}${x.sets ? ` ${x.sets}x${x.reps || ''}` : ''}`).filter(Boolean).join(', ')
        return `• ${e.day} (${e.focus || 'Training'}): ${exNames || 'Scheduled'}`
      }
      return `• ${e.day}: ${e.exercise || 'Rest'}${e.sets ? ` (${e.sets}x${e.repetitions || ''})` : ''}`
    }).join('\n')
    return {
      body: `Workout Plan: ${wp.title}${wp.goal ? ` (${wp.goal})` : ''}\n${items || 'No exercises listed.'}${wp.feedback ? `\nTrainer note: ${wp.feedback}` : ''}`,
      message_type: 'text',
      metadata: {buttons: [{id: 'diet', label: 'Diet Plan'}, {id: 'menu', label: 'Main Menu'}]}
    }
  }

  if (cmd === 'diet') {
    const {data: dp} = await db.from('diet_plans').select('title,content,attachment').eq('gym_id', gymId).eq('member_id', memberId).maybeSingle()
    if (!dp) return {body: 'No diet schedule assigned yet. Ask your trainer for guidance.', message_type: 'text', metadata: {buttons: [{id: 'trainer', label: 'My Trainer'}, {id: 'menu', label: 'Main Menu'}]}}
    const items = (dp.content as Record<string, string>[]).slice(0, 7).map(e => `• ${e.day}: ${e.instructions || ''}`).join('\n')
    return {
      body: `Diet Plan: ${dp.title}\n${items || 'See trainer notes.'}${dp.attachment ? '\n(Private PDF attachment available in Training plans.)' : ''}`,
      message_type: 'text',
      metadata: {buttons: [{id: 'workout', label: 'Workout Plan'}, {id: 'menu', label: 'Main Menu'}]}
    }
  }

  if (cmd === 'trainer') {
    if (!member.trainer_id) {
      return {body: 'No personal trainer is currently assigned to your profile.', message_type: 'text', metadata: {buttons: [{id: 'contact', label: 'Gym Contact'}, {id: 'menu', label: 'Main Menu'}]}}
    }
    const {data: staff} = await db.rpc('gym_staff_directory', {g: gymId})
    const trainer = (staff as {user_id: string; full_name: string}[] | null)?.find(s => s.user_id === member.trainer_id)
    return {
      body: `Assigned Trainer: ${trainer?.full_name || 'Assigned Gym Trainer'}\nAsk reception to schedule a session or update your workout plan.`,
      message_type: 'text',
      metadata: {buttons: [{id: 'workout', label: 'Workout Plan'}, {id: 'diet', label: 'Diet Plan'}, {id: 'menu', label: 'Main Menu'}]}
    }
  }

  if (cmd === 'contact') {
    return {
      body: `${gym.name}\nPhone: ${gym.phone || 'Not listed'}\nAddress: ${gym.address || 'Not listed'}\nTimezone: ${gym.timezone}${gym.upi_id ? `\nUPI ID: ${gym.upi_id}` : ''}`,
      message_type: 'text',
      metadata: {buttons: [{id: 'renew', label: 'Renew Now'}, {id: 'menu', label: 'Main Menu'}]}
    }
  }

  if (cmd === 'switch') {
    if (userGyms.length <= 1) {
      return {body: `You are currently connected to ${gym.name}. No other gyms are linked to your account.`, message_type: 'text', metadata: {buttons: [{id: 'menu', label: 'Main Menu'}]}}
    }
    return {
      body: 'Choose a gym workspace to switch:',
      message_type: 'interactive',
      metadata: {
        gyms: userGyms,
        buttons: userGyms.map(g => ({id: 'gym/' + g.id, label: g.name}))
      }
    }
  }

  if (cmd.startsWith('gym/')) {
    const targetGym = userGyms.find(g => g.id === cmd.slice(4))
    if (!targetGym) return {body: 'That gym is not available on your account.', message_type: 'text', metadata: {buttons: [{id: 'menu', label: 'Main Menu'}]}}
    return {
      body: `Switching workspace to ${targetGym.name}…`,
      message_type: 'system',
      metadata: {switch_gym_id: targetGym.id, buttons: [{id: 'menu', label: 'Main Menu'}]}
    }
  }

  return {
    body: `Sorry, I did not recognize "${input.slice(0, 60)}". Try tapping an option below or type "menu" / "help" / "నమస్కారం".`,
    message_type: 'interactive',
    metadata: {buttons: MENU_BUTTONS.slice(0, 8)}
  }
}
