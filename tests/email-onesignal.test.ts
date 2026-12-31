import { describe, expect, it } from 'vitest'
import { createHmac } from 'node:crypto'
import { normalizeEmail, validateEmail, validateStrongPassword } from '../lib/email'
import { computeOneSignalIdentityHash, sendOneSignalNotification } from '../lib/onesignal'

describe('email validation & typo suggestions', () => {
  it('normalizes whitespace and casing safely', () => {
    expect(normalizeEmail('  Owner@Example.COM  ')).toBe('owner@example.com')
  })

  it('accepts valid emails across standard and custom domains', () => {
    expect(validateEmail('member@orbitgym.in').valid).toBe(true)
    expect(validateEmail('user+tag@sub.domain.co.uk').valid).toBe(true)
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
