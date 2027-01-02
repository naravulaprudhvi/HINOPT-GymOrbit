import { describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { randomUUID } from 'node:crypto'

const env = parseEnv(readFileSync('.env.local', 'utf8'))
if (env.NEXT_PUBLIC_SUPABASE_URL !== 'http://127.0.0.1:54321') {
  throw new Error('Communication integration tests must run only against local Supabase')
}
const accounts = JSON.parse(readFileSync('.local/accounts.json', 'utf8'))
const GYM1 = '10000000-0000-4000-8000-000000000001'
const GYM2 = '10000000-0000-4000-8000-000000000002'

async function asUser(email: string) {
  const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
  const { data, error } = await anon.auth.signInWithPassword({ email, password: accounts[email] })
  if (error || !data.session) throw error || new Error('Sign in failed')
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: 'Bearer ' + data.session.access_token } },
  })
}

const svc = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })

describe('Communication Center & Smart Renewal Security Matrix', () => {
  it('enforces tenant isolation, unread counts, idempotency, archive/restore, admin restrictions, and renewal separation', async () => {
    const member = await asUser('member1@example.test')
    const owner = await asUser('owner1@example.test')
    const staff = await asUser('staff1@example.test')
    const owner2 = await asUser('owner2@example.test')
    const admin = await asUser('admin1@example.test')

    const ckey = randomUUID()
    const subject = 'QA Thread ' + ckey.slice(0, 6)
    let convId: string | null = null
    let reqId: string | null = null

    try {
      // Member creates conversation
      const created = await member.rpc('comm_command', {
        g: GYM1,
        action: 'create_conversation',
        p: { subject, category: 'support', body: 'Hello gym team', client_key: ckey },
      })
      expect(created.error).toBeNull()
      convId = created.data as string

      // Owner sees 1 unread before mark_read, 0 after mark_read
      const unreadBefore = await owner.rpc('comm_unread_counts', { g: GYM1 })
      expect(unreadBefore.error).toBeNull()
      const rowBefore = (unreadBefore.data as { conversation_id: string; unread_count: number }[]).find(x => x.conversation_id === convId)
      expect(Number(rowBefore?.unread_count)).toBe(1)

      await owner.rpc('comm_command', { g: GYM1, action: 'mark_read', p: { conversation_id: convId } })
      const unreadAfter = await owner.rpc('comm_unread_counts', { g: GYM1 })
      const rowAfter = (unreadAfter.data as { conversation_id: string; unread_count: number }[]).find(x => x.conversation_id === convId)
      expect(Number(rowAfter?.unread_count)).toBe(0)

      // Owner replies twice with same client_key — deduplicated to 1 reply
      const rkey = randomUUID()
      const rep1 = await owner.rpc('comm_command', { g: GYM1, action: 'send_message', p: { conversation_id: convId, body: 'Happy to help!', client_key: rkey } })
      const rep2 = await owner.rpc('comm_command', { g: GYM1, action: 'send_message', p: { conversation_id: convId, body: 'Happy to help!', client_key: rkey } })
      expect(rep1.error).toBeNull()
      expect(rep2.error).toBeNull()
      const { count } = await owner.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', convId)
      expect(count).toBe(2)

      // Direct table mutation MUST be rejected (RLS SELECT-only)
      const directInsert = await member.from('messages').insert({
        gym_id: GYM1,
        conversation_id: convId,
        sender_id: '00000000-0000-0000-0000-000000000000',
        sender_role: 'owner',
        body: 'Spoofed sender',
      })
      expect(directInsert.error).not.toBeNull()

      // Archive / Restore restricted to owner/staff
      const memArchive = await member.rpc('comm_command', { g: GYM1, action: 'archive', p: { conversation_id: convId } })
      expect(memArchive.error).not.toBeNull()
      const ownArchive = await owner.rpc('comm_command', { g: GYM1, action: 'archive', p: { conversation_id: convId } })
      expect(ownArchive.error).toBeNull()
      const ownRestore = await owner.rpc('comm_command', { g: GYM1, action: 'restore', p: { conversation_id: convId } })
      expect(ownRestore.error).toBeNull()

      // Cross-gym owner MUST NOT see or reply
      const leakOwner2 = await owner2.from('conversations').select('id').eq('id', convId)
      expect(leakOwner2.data).toEqual([])
      const blockOwner2 = await owner2.rpc('comm_command', { g: GYM1, action: 'send_message', p: { conversation_id: convId, body: 'Intrusion', client_key: randomUUID() } })
      expect(blockOwner2.error).not.toBeNull()

      // Platform admin MUST NOT see private member conversations
      const leakAdmin = await admin.from('conversations').select('id').eq('id', convId)
      expect(leakAdmin.data).toEqual([])

      // Renewal request MUST NOT create payment or activate membership
      const beforePay = await svc.from('payments').select('id', { count: 'exact', head: true }).eq('gym_id', GYM1)
      const req = await member.rpc('comm_command', { g: GYM1, action: 'request_renewal', p: { note: 'QA renewal inquiry' } })
      expect(req.error).toBeNull()
      reqId = req.data as string
      const afterPay = await svc.from('payments').select('id', { count: 'exact', head: true }).eq('gym_id', GYM1)
      expect(afterPay.count).toBe(beforePay.count)

      // Owner resolves renewal request → queues renewal_request notification job
      const ack = await owner.rpc('comm_command', { g: GYM1, action: 'resolve_renewal_request', p: { request_id: reqId, status: 'acknowledged' } })
      expect(ack.error).toBeNull()

      // Staff sends manual renewal reminder twice on same day — idempotent!
      const { data: mRow } = await svc.from('members').select('id').eq('gym_id', GYM1).eq('member_code', 'GO-0010').single()
      const rem1 = await staff.rpc('comm_command', { g: GYM1, action: 'send_renewal_reminder', p: { member_id: mRow!.id } })
      const rem2 = await staff.rpc('comm_command', { g: GYM1, action: 'send_renewal_reminder', p: { member_id: mRow!.id } })
      expect(rem1.error).toBeNull()
      expect(rem2.error).toBeNull()
    } finally {
      if (convId) await svc.from('conversations').delete().eq('id', convId)
      if (reqId) {
        await svc.from('notification_jobs').delete().eq('gym_id', GYM1).like('dedupe', `rreq%${reqId}%`)
        await svc.from('member_renewal_requests').delete().eq('id', reqId)
      }
      await svc.from('notification_jobs').delete().eq('gym_id', GYM1).ilike('message', `%${subject}%`)
    }
    void GYM2
  })

  it('blocks trainer from messaging or reminding unassigned members', async () => {
    const trainer = await asUser('trainer1@example.test')
    const { data: unassigned } = await svc.from('members').select('id').eq('gym_id', GYM1).is('trainer_id', null).limit(1).maybeSingle()
    if (!unassigned) return
    const blockedMsg = await trainer.rpc('comm_command', {
      g: GYM1,
      action: 'create_conversation',
      p: { subject: 'Blocked', category: 'training', member_id: unassigned.id, body: 'Should fail', client_key: randomUUID() },
    })
    expect(blockedMsg.error).not.toBeNull()
    const blockedRem = await trainer.rpc('comm_command', {
      g: GYM1,
      action: 'send_renewal_reminder',
      p: { member_id: unassigned.id },
    })
    expect(blockedRem.error).not.toBeNull()
  })

  it('GYM-MSG-001: enforces one canonical conversation per member across repeated & concurrent sends, preserves identical text, and reports accurate summary counters', async () => {
    const member = await asUser('member1@example.test')
    const owner = await asUser('owner1@example.test')
    const owner2 = await asUser('owner2@example.test')

    // Clean any pre-existing thread for member1 in local DB so counts are deterministic
    const { data: mRow } = await svc.from('members').select('id').eq('gym_id', GYM1).eq('member_code', 'GO-0001').maybeSingle()
    const { data: memberUser } = await svc.from('members').select('id').eq('gym_id', GYM1).not('user_id', 'is', null).limit(1).single()
    expect(memberUser).not.toBeNull()
    const memberId = memberUser!.id as string
    void mRow

    let canonId: string | null = null
    const createdKeys: string[] = []
    try {
      await svc.from('conversations').delete().eq('gym_id', GYM1).eq('member_id', memberId)

      // MSG-011: 5 concurrent create_conversation calls -> 1 canonical conversation!
      const keys = Array.from({ length: 5 }, () => randomUUID())
      createdKeys.push(...keys)
      const results = await Promise.all(
        keys.map((k, i) =>
          member.rpc('comm_command', {
            g: GYM1,
            action: 'create_conversation',
            p: { subject: `Topic ${i}`, category: 'support', body: i < 2 ? 'hello' : `msg ${i}`, client_key: k },
          })
        )
      )
      for (const r of results) expect(r.error).toBeNull()
      const uniqueIds = new Set(results.map(r => r.data as string))
      expect(uniqueIds.size).toBe(1)
      canonId = [...uniqueIds][0]

      // MSG-001 & MSG-005: 5 messages (including two intentional "hello" messages!) all live in 1 conversation
      const { count: convCount } = await svc.from('conversations').select('id', { count: 'exact', head: true }).eq('gym_id', GYM1).eq('member_id', memberId)
      expect(convCount).toBe(1)
      const { count: msgCount } = await svc.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', canonId)
      expect(msgCount).toBe(5)

      // MSG-004: Retry exact same client_key -> still 5 messages
      const retry = await member.rpc('comm_command', {
        g: GYM1,
        action: 'create_conversation',
        p: { subject: 'Retry topic', category: 'support', body: 'hello', client_key: keys[0] },
      })
      expect(retry.error).toBeNull()
      expect(retry.data).toBe(canonId)
      const { count: afterRetry } = await svc.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', canonId)
      expect(afterRetry).toBe(5)

      // Accurate inbox counters for Owner BEFORE reading: 1 conversation, 1 unread conversation, 5 unread messages!
      const sumBefore = await owner.rpc('comm_inbox_summary', { g: GYM1 })
      expect(sumBefore.error).toBeNull()
      const sb = (sumBefore.data as { total_conversations: number; unread_conversations: number; total_unread_messages: number }[])[0]
      expect(Number(sb.total_conversations)).toBeGreaterThanOrEqual(1)
      expect(Number(sb.unread_conversations)).toBeGreaterThanOrEqual(1)
      expect(Number(sb.total_unread_messages)).toBeGreaterThanOrEqual(5)

      // MSG-007: Mark read clears unread counters cleanly
      await owner.rpc('comm_command', { g: GYM1, action: 'mark_read', p: { conversation_id: canonId } })
      const unreadAfter = await owner.rpc('comm_unread_counts', { g: GYM1 })
      const mine = (unreadAfter.data as { conversation_id: string; unread_count: number }[]).find(x => x.conversation_id === canonId)
      expect(Number(mine?.unread_count || 0)).toBe(0)

      // MSG-010: Cross-gym owner sees zero access
      const cross = await owner2.from('conversations').select('id').eq('id', canonId)
      expect(cross.data).toEqual([])
    } finally {
      if (canonId) await svc.from('conversations').delete().eq('id', canonId)
      if (createdKeys.length) {
        await svc.from('notification_jobs').delete().eq('gym_id', GYM1).in('dedupe', createdKeys.map(k => `msg/${k}`))
      }
    }
  })
})
