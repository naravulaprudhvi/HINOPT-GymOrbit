import { fail } from '@/lib/server'
import { processPushJobs } from '@/lib/push-worker'

async function handle(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== 'Bearer ' + process.env.CRON_SECRET) {
    return fail('Unauthorized', 401)
  }
  const result = await processPushJobs()
  if (!result.ok) return fail(result.error || 'Queue unavailable', result.status)
  return Response.json({ claimed: result.claimed, provider: result.provider })
}

export const POST = handle
export const GET = handle
