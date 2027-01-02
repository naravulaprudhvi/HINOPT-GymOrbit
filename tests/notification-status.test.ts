import { describe, expect, it } from 'vitest'
import { MAX_PUSH_ATTEMPTS, notificationJobStatus } from '@/lib/domain'

describe('notificationJobStatus', () => {
  it('returns pending when status is missing and attempts is 0 or null', () => {
    expect(notificationJobStatus({})).toBe('pending')
    expect(notificationJobStatus({ status: undefined, completed_at: null, attempts: 0 })).toBe('pending')
    expect(notificationJobStatus({ status: '', completed_at: null, attempts: null })).toBe('pending')
    expect(notificationJobStatus({ attempts: -2 })).toBe('pending')
    expect(notificationJobStatus({ attempts: Number.NaN })).toBe('pending')
  })

  it('returns retrying when attempts is between 1 and MAX_PUSH_ATTEMPTS - 1', () => {
    expect(notificationJobStatus({ completed_at: null, attempts: 1 })).toBe('retrying')
    expect(notificationJobStatus({ completed_at: null, attempts: 3 })).toBe('retrying')
    expect(notificationJobStatus({ completed_at: null, attempts: MAX_PUSH_ATTEMPTS - 1 })).toBe('retrying')
  })

  it('returns failed only when attempts reaches MAX_PUSH_ATTEMPTS without completion', () => {
    expect(notificationJobStatus({ completed_at: null, attempts: MAX_PUSH_ATTEMPTS })).toBe('failed')
    expect(notificationJobStatus({ completed_at: null, attempts: MAX_PUSH_ATTEMPTS + 2 })).toBe('failed')
  })

  it('returns delivered when completed_at is present regardless of prior attempts', () => {
    expect(notificationJobStatus({ completed_at: '2027-01-02T05:00:00Z', attempts: 0 })).toBe('delivered')
    expect(notificationJobStatus({ completed_at: '2027-01-02T05:00:00Z', attempts: 3 })).toBe('delivered')
    expect(notificationJobStatus({ completed_at: '2027-01-02T05:00:00Z', attempts: 6 })).toBe('delivered')
  })

  it('preserves explicit status strings normalized to lowercase', () => {
    expect(notificationJobStatus({ status: 'Sent', completed_at: null, attempts: 0 })).toBe('sent')
    expect(notificationJobStatus({ status: '  FAILED  ', completed_at: null, attempts: 1 })).toBe('failed')
  })
})
