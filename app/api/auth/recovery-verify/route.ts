import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { normalizeEmail, validateEmail, validateStrongPassword } from '@/lib/email'
import { fail, privileged, sameOrigin } from '@/lib/server'

const bodySchema = z.object({
  email: z.string().min(3).max(254),
  otp: z.string().regex(/^\d{6}$/),
  password: z.string().min(8).max(128),
})

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail('Invalid origin', 403)
  const raw = await req.text()
  if (raw.length > 4096) return fail('Request too large', 413)

  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return fail('Invalid request', 400)
  }
  const parsed = bodySchema.safeParse(json)
  if (!parsed.success) {
    return fail('Enter a valid email, 6-digit recovery code, and new password.', 400)
  }

  const emailCheck = validateEmail(parsed.data.email)
  if (!emailCheck.valid) return fail(emailCheck.error || 'Enter a valid email address.', 400)

  const pwError = validateStrongPassword(parsed.data.password)
  if (pwError) return fail(pwError, 400)

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
  const anon =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY
  if (!url || !anon) return fail('Authentication service unavailable.', 503)

  const email = normalizeEmail(emailCheck.normalized)
  const emailHash = createHash('sha256').update(email).digest('hex')
  const adminDb = privileged()

  // Restart-proof server-side attempt lockout (max 5 failed attempts per 15 min).
  const allowed = await adminDb.rpc('check_recovery_attempt', { p_email_hash: emailHash })
  if (allowed.data === false) {
    return fail('Too many invalid attempts. Please wait 15 minutes before trying again.', 429)
  }

  // Verify the 6-digit OTP strictly as a Supabase password recovery token.
  const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const verified = await client.auth.verifyOtp({
    email,
    token: parsed.data.otp,
    type: 'recovery',
  })
  if (verified.error || !verified.data.session) {
    await adminDb.rpc('record_recovery_failure', { p_email_hash: emailHash })
    return fail('Invalid or expired recovery code. Request a new code and try again.', 400)
  }

  const updated = await client.auth.updateUser({ password: parsed.data.password })
  if (updated.error) {
    await client.auth.signOut({ scope: 'global' }).catch(() => {})
    return fail('Could not update password. Choose a stronger password or request a new code.', 400)
  }

  // Clear attempts on success and revoke all existing sessions globally.
  await adminDb.rpc('clear_recovery_attempts', { p_email_hash: emailHash })
  await client.auth.signOut({ scope: 'global' }).catch(() => {})
  return Response.json(
    { ok: true, message: 'Password updated. Please sign in with your new password.' },
    { headers: { 'Cache-Control': 'private, no-store, max-age=0' } },
  )
}
