import { describe, expect, it } from 'vitest'
import { createHmac } from 'node:crypto'
import { normalizeEmail, validateEmail, validateStrongPassword } from '../lib/email'
import {
  computeOneSignalIdentityHash,
  computeOneSignalIdentityJwt,
  sendOneSignalNotification,
} from '../lib/onesignal'

describe('email validation & typo suggestions', () => {
  it('normalizes whitespace and casing safely', () => {
    expect(normalizeEmail('  Owner@Example.COM  ')).toBe('owner@example.com')
  })

  it('accepts valid emails across standard, custom, and isolated demo domains', () => {
    expect(validateEmail('member@orbitgym.in').valid).toBe(true)
    expect(validateEmail('user+tag@sub.domain.co.uk').valid).toBe(true)
    expect(validateEmail('real.person@gmail.com').valid).toBe(true)
    expect(validateEmail('OWNER@STUDIO.IO').normalized).toBe('owner@studio.io')
    expect(validateEmail('owner1@example.test').valid).toBe(true)
  })

  it('rejects malformed or blank emails', () => {
    expect(validateEmail('').valid).toBe(false)
    expect(validateEmail('not-an-email').valid).toBe(false)
    expect(validateEmail('.lead@example.com').valid).toBe(false)
    expect(validateEmail('two..dots@example.com').valid).toBe(false)
    expect(validateEmail('user@domain').valid).toBe(false)
  })

  it('suggests fixes for common domain typos without blocking legitimate domains', () => {
    const typo = validateEmail('mira@gmial.com')
    expect(typo.valid).toBe(true)
    expect(typo.suggestion).toBe('mira@gmail.com')
    expect(validateEmail('mira@hotmial.com').suggestion).toBe('mira@hotmail.com')
  })

  it('enforces strong passwords (min 8 chars with letters and numbers)', () => {
    expect(validateStrongPassword('short1')).toBeTruthy()
    expect(validateStrongPassword('onlyletters')).toBeTruthy()
    expect(validateStrongPassword('123456789')).toBeTruthy()
    expect(validateStrongPassword('GymOrbit2026')).toBeNull()
  })
})

describe('OneSignal server helpers', () => {
  it('computes HMAC-SHA256 identity hash bound to Supabase user ID', () => {
    const prev = process.env.ONESIGNAL_REST_API_KEY
    process.env.ONESIGNAL_REST_API_KEY = 'test-onesignal-key'
    try {
      const uid = '11111111-2222-4333-8444-555555555555'
      const expected = createHmac('sha256', 'test-onesignal-key').update(uid).digest('hex')
      expect(computeOneSignalIdentityHash(uid)).toBe(expected)
    } finally {
      if (prev === undefined) delete process.env.ONESIGNAL_REST_API_KEY
      else process.env.ONESIGNAL_REST_API_KEY = prev
    }
  })

  it('signs a short-lived HS256 JWT when ONESIGNAL_IDENTITY_JWT_SECRET is set', () => {
    const prevSecret = process.env.ONESIGNAL_IDENTITY_JWT_SECRET
    const prevApp = process.env.ONESIGNAL_APP_ID
    process.env.ONESIGNAL_IDENTITY_JWT_SECRET = 'jwt-test-secret'
    process.env.ONESIGNAL_APP_ID = 'app-test-id'
    try {
      const uid = '11111111-2222-4333-8444-555555555555'
      const jwt = computeOneSignalIdentityJwt(uid, 300)
      expect(jwt).toBeTruthy()
      const parts = jwt!.split('.')
      expect(parts).toHaveLength(3)
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        iss: string
        sub: string
        iat: number
        exp: number
      }
      expect(payload.iss).toBe('app-test-id')
      expect(payload.sub).toBe(uid)
      expect(payload.exp - payload.iat).toBe(300)
    } finally {
      if (prevSecret === undefined) delete process.env.ONESIGNAL_IDENTITY_JWT_SECRET
      else process.env.ONESIGNAL_IDENTITY_JWT_SECRET = prevSecret
      if (prevApp === undefined) delete process.env.ONESIGNAL_APP_ID
      else process.env.ONESIGNAL_APP_ID = prevApp
    }
  })

  it('skips cleanly without throwing when credentials are absent', async () => {
    const prevId = process.env.ONESIGNAL_APP_ID
    const prevKey = process.env.ONESIGNAL_REST_API_KEY
    delete process.env.ONESIGNAL_APP_ID
    delete process.env.ONESIGNAL_REST_API_KEY
    try {
      const res = await sendOneSignalNotification({
        externalUserIds: ['u1'],
        title: 'Test',
        body: 'Body',
      })
      expect(res.ok).toBe(false)
      expect(res.skipped).toBe(true)
    } finally {
      if (prevId !== undefined) process.env.ONESIGNAL_APP_ID = prevId
      if (prevKey !== undefined) process.env.ONESIGNAL_REST_API_KEY = prevKey
    }
  })
})

describe('recovery-verify route env fallback', () => {
  it('returns 503 cleanly when neither anon nor publishable Supabase key is configured', async () => {
    const { POST } = await import('../app/api/auth/recovery-verify/route')
    const saved = {
      url: process.env.NEXT_PUBLIC_SUPABASE_URL,
      surl: process.env.SUPABASE_URL,
      anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      pub: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      sanon: process.env.SUPABASE_ANON_KEY,
    }
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.SUPABASE_URL
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    delete process.env.SUPABASE_ANON_KEY
    try {
      const req = new Request('http://localhost:3000/api/auth/recovery-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' },
        body: JSON.stringify({
          email: 'user@example.com',
          otp: '123456',
          password: 'NewPassword123',
        }),
      })
      const res = await POST(req)
      expect(res.status).toBe(503)
      const json = (await res.json()) as { error?: string }
      expect(json.error).toMatch(/unavailable/i)
    } finally {
      if (saved.url !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = saved.url
      if (saved.surl !== undefined) process.env.SUPABASE_URL = saved.surl
      if (saved.anon !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = saved.anon
      if (saved.pub !== undefined) process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = saved.pub
      if (saved.sanon !== undefined) process.env.SUPABASE_ANON_KEY = saved.sanon
    }
  })
})
