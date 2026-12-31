import { caller, fail } from '@/lib/server'
import {
  computeOneSignalIdentityHash,
  computeOneSignalIdentityJwt,
  isOneSignalConfigured,
  oneSignalAppId,
} from '@/lib/onesignal'

export async function GET(req: Request) {
  const who = await caller(req)
  if (!who) return fail('Sign in required', 401)
  if (!isOneSignalConfigured()) {
    return Response.json(
      { configured: false, externalId: who.user.id },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } },
    )
  }
  const jwtToken = computeOneSignalIdentityJwt(who.user.id)
  const identityHash = computeOneSignalIdentityHash(who.user.id)
  return Response.json(
    {
      configured: true,
      appId: oneSignalAppId(),
      externalId: who.user.id,
      jwtToken,
      identityHash,
      verificationMode: jwtToken ? 'jwt' : 'hmac',
    },
    { headers: { 'Cache-Control': 'private, no-store, max-age=0' } },
  )
}
