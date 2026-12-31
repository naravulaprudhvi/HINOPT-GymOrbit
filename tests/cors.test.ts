import { describe, it, expect } from 'vitest'
import { isAllowedMobileOrigin, isAllowedOrigin, mobileCorsHeaders } from '../lib/cors'

describe('strict mobile origin allowlist CORS', () => {
  const reqOrigin = 'https://hinopt-gymorbit.vercel.app'

  it('allows only exact bundled Capacitor Android and iOS origins', () => {
    expect(isAllowedMobileOrigin('https://localhost')).toBe(true)
    expect(isAllowedMobileOrigin('capacitor://localhost')).toBe(true)
    expect(isAllowedOrigin('https://localhost', reqOrigin, reqOrigin)).toBe(true)
    expect(isAllowedOrigin('capacitor://localhost', reqOrigin, reqOrigin)).toBe(true)
  })

  it('allows same-origin and absent origin without emitting wildcard CORS headers', () => {
    expect(isAllowedOrigin(null, reqOrigin, reqOrigin)).toBe(true)
    expect(isAllowedOrigin(reqOrigin, reqOrigin, reqOrigin)).toBe(true)
    expect(mobileCorsHeaders(null)).toEqual({})
    expect(mobileCorsHeaders(reqOrigin)).toEqual({})
  })

  it('rejects untrusted, non-TLS, subdomain-spoofed, and null origins', () => {
    const evil = [
      'https://evil.example',
      'https://localhost.evil.com',
      'https://evil-localhost',
      'http://localhost',
      'http://127.0.0.1:3000',
      'capacitor://evil.example',
      'null',
    ]
    for (const origin of evil) {
      expect(isAllowedMobileOrigin(origin)).toBe(false)
      expect(isAllowedOrigin(origin, reqOrigin, reqOrigin)).toBe(false)
      expect(mobileCorsHeaders(origin)).toEqual({})
    }
  })

  it('emits exact origin, no wildcard, and no credential-cookie CORS header for mobile', () => {
    const h = mobileCorsHeaders('https://localhost')
    expect(h['Access-Control-Allow-Origin']).toBe('https://localhost')
    expect(h['Access-Control-Allow-Origin']).not.toBe('*')
    expect(h['Access-Control-Allow-Credentials']).toBeUndefined()
    expect(h['Access-Control-Allow-Headers']).toContain('Authorization')
    expect(h['Access-Control-Allow-Methods']).toContain('OPTIONS')
    expect(h['Vary']).toContain('Origin')
  })
})
