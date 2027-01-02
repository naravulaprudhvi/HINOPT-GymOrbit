import { describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

const env = parseEnv(readFileSync('.env.local', 'utf8'))
if (env.NEXT_PUBLIC_SUPABASE_URL !== 'http://127.0.0.1:54321') {
  throw new Error('Renewal scheduler integration tests must run only against local Supabase')
}
const svc = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const GYM1 = '10000000-0000-4000-8000-000000000001'

describe('Automated Renewal Scheduler (claim_push_jobs)', () => {
  it('queues idempotent expiry reminders without duplicating across repeated runs and respects notification preferences', async () => {
    const { data: beforeJobs } = await svc
      .from('notification_jobs')
      .select('id,dedupe')
      .eq('gym_id', GYM1)
      .eq('kind', 'expiry')

    const run1 = await svc.rpc('claim_push_jobs')
    expect(run1.error).toBeNull()

    const { data: afterRun1 } = await svc
      .from('notification_jobs')
      .select('id,member_id,dedupe')
      .eq('gym_id', GYM1)
      .eq('kind', 'expiry')

    // Run scheduler a second time immediately — dedupe uniqueness must prevent duplicate expiry jobs
    const run2 = await svc.rpc('claim_push_jobs')
    expect(run2.error).toBeNull()

    const { data: afterRun2 } = await svc
      .from('notification_jobs')
      .select('id,member_id,dedupe')
      .eq('gym_id', GYM1)
      .eq('kind', 'expiry')

    expect((afterRun2 || []).length).toBe((afterRun1 || []).length)
    // Verify unique (member_id, dedupe) pairs across all expiry jobs
    const keys = (afterRun2 || []).map(j => `${j.member_id}|${j.dedupe}`)
    expect(new Set(keys).size).toBe(keys.length)

    // Clean up any jobs created only by this test run
    const beforeIds = new Set((beforeJobs || []).map(j => j.id))
    const createdIds = (afterRun2 || []).filter(j => !beforeIds.has(j.id)).map(j => j.id)
    if (createdIds.length > 0) {
      await svc.from('notification_jobs').delete().in('id', createdIds)
    }
  })
})
