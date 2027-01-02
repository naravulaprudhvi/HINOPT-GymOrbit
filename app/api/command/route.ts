import { after } from 'next/server'
import { command, validEndpoint } from '@/lib/domain'
import { caller, fail, sameOrigin } from '@/lib/server'
import { drainPushJobs, isNotificationAction } from '@/lib/push-worker'

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail('Invalid origin', 403)
  const who = await caller(req)
  if (!who) return fail('Sign in required', 401)
  const raw = await req.text()
  if (raw.length > 44000) return fail('Request too large', 413)
  let body
  try { body = command.parse(JSON.parse(raw)) } catch { return fail('Invalid request', 400) }
  if (body.action === 'push' && !validEndpoint(String((body.payload.subscription as { endpoint?: string })?.endpoint))) {
    return fail('Unsupported push endpoint', 400)
  }
  const { data, error } = body.action === 'messaging_consent'
    ? await who.db.rpc('messaging_consent', { g: body.gym, enabled: body.payload.enabled === true })
    : body.action === 'wa_unlink'
      ? await who.db.rpc('disconnect_whatsapp', { g: body.gym })
      : body.action === 'correction' && body.payload.amount !== undefined
        ? await who.db.rpc('correct_payment', { g: body.gym, item: body.payload.id, p: body.payload })
        : body.action.startsWith('att_')
          ? await who.db.rpc('attendance_action', { g: body.gym, action: body.action.slice(4), p: body.payload })
          : body.action.startsWith('wk_')
            ? await who.db.rpc('workout_command', { g: body.gym, action: body.action.slice(3), p: body.payload })
            : body.action.startsWith('comm_')
              ? await who.db.rpc('comm_command', { g: body.gym, action: body.action.slice(5), p: body.payload })
              : await who.db.rpc('gym_command', { g: body.gym, action: body.action, p: body.payload })
  if (error) {
    return fail(
      ({ 23505: 'This record already exists.', P0002: 'Record unavailable.', 23514: 'Check the values you entered.' } as Record<string, string>)[error.code]
        || (error.code === 'P0001' ? error.message : 'Operation could not be completed.'),
      error.message === 'Please wait a minute' ? 429 : error.code === 'P0001' ? 403 : 400,
    )
  }
  // Non-blocking immediate push dispatch for notification-producing commands after DB commit.
  if (isNotificationAction(body.action)) {
    try {
      after(async () => {
        try {
          await drainPushJobs({ maxBatches: 3, maxMs: 8000 })
        } catch (err) {
          console.error('[push-after] dispatch failed', (err as Error)?.name || 'Error')
        }
      })
    } catch {
      // Called outside a Next.js request scope (e.g., direct Vitest route invocation); scheduled worker handles delivery.
    }
  }
  return Response.json({ id: data })
}
