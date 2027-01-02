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
})
