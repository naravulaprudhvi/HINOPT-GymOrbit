const DEFAULT_TZ = 'Asia/Kolkata'

function parseDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  const raw = String(value).trim()
  if (!raw) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const d = new Date(`${raw}T12:00:00Z`)
    return Number.isNaN(d.getTime()) ? null : d
  }
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * Formats an ISO date (YYYY-MM-DD), ISO timestamp, or Date as DD-MM-YYYY.
 * Keeps database/API values untouched in ISO format.
 */
export function formatDate(value: string | Date | null | undefined, timeZone = DEFAULT_TZ): string {
  if (!value) return '—'
  const raw = typeof value === 'string' ? value.trim() : ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-')
    return `${d}-${m}-${y}`
  }
  const d = parseDate(value)
  if (!d) return typeof value === 'string' ? value : '—'
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone,
    }).formatToParts(d)
    const day = parts.find(p => p.type === 'day')?.value || '01'
    const month = parts.find(p => p.type === 'month')?.value || '01'
    const year = parts.find(p => p.type === 'year')?.value || '1970'
    return `${day}-${month}-${year}`
  } catch {
    const y = String(d.getUTCFullYear()).padStart(4, '0')
    const m = String(d.getUTCMonth() + 1).padStart(2, '0')
    const day = String(d.getUTCDate()).padStart(2, '0')
    return `${day}-${m}-${y}`
  }
}

/**
 * Formats an ISO timestamp or Date in 12-hour AM/PM format (e.g., 06:30 PM).
 */
export function formatTime(value: string | Date | null | undefined, timeZone = DEFAULT_TZ): string {
  const d = parseDate(value)
  if (!d) return '—'
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone,
    }).format(d)
  } catch {
    return d.toISOString().slice(11, 16)
  }
}

/**
 * Formats an ISO timestamp or Date as "DD-MM-YYYY, hh:mm AM/PM".
 */
export function formatDateTime(value: string | Date | null | undefined, timeZone = DEFAULT_TZ): string {
  const d = parseDate(value)
  if (!d) return '—'
  return `${formatDate(d, timeZone)}, ${formatTime(d, timeZone)}`
}

/**
 * Formats an ISO date as a readable day header with DD-MM-YYYY (e.g., "Thursday, 31-12-2026").
 */
export function formatDayHeader(value: string | Date = new Date(), timeZone = DEFAULT_TZ): string {
  const d = parseDate(value) || new Date()
  let weekday = ''
  try {
    weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone }).format(d)
  } catch {
    weekday = d.toUTCString().slice(0, 3)
  }
  return `${weekday}, ${formatDate(d, timeZone)}`
}

/**
 * Returns today's date in YYYY-MM-DD in the given gym timezone (for internal comparisons only).
 */
export function todayIso(timeZone = DEFAULT_TZ): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

/**
 * Returns the actual weekday name (e.g., "Thursday") for an ISO date or timestamp in the gym timezone.
 */
export function formatWeekday(value: string | Date | null | undefined, timeZone = DEFAULT_TZ): string {
  const d = parseDate(value)
  if (!d) return ''
  try {
    return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone }).format(d)
  } catch {
    return ''
  }
}

/**
 * Returns signed duration in minutes between check-in and check-out (negative means invalid ordering), or null if incomplete.
 */
export function sessionMinutes(checkInIso: string | null | undefined, checkOutIso: string | null | undefined): number | null {
  const start = parseDate(checkInIso)
  const end = parseDate(checkOutIso)
  if (!start || !end) return null
  return Math.round((end.getTime() - start.getTime()) / 60000)
}

/**
 * Formats a session duration between check-in and check-out timestamps.
 * Explicitly flags invalid checkout-before-check-in records instead of clamping to 0m.
 */
export function formatDuration(checkInIso: string | null | undefined, checkOutIso: string | null | undefined): string {
  const diffMin = sessionMinutes(checkInIso, checkOutIso)
  if (diffMin === null) return ''
  if (diffMin < 0) return 'Invalid timestamp'
  if (diffMin < 60) return `${diffMin}m`
  const h = Math.floor(diffMin / 60)
  const m = diffMin % 60
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

/**
 * Checks whether an ISO date (YYYY-MM-DD) falls inside an inclusive membership term.
 */
export function isDateWithinTerm(dateIso: string, startIso: string | null | undefined, endIso: string | null | undefined): boolean {
  if (!dateIso || !startIso || !endIso) return false
  return dateIso >= startIso.slice(0, 10) && dateIso <= endIso.slice(0, 10)
}

/**
 * Converts a YYYY-MM-DD or ISO timestamp string into DD-MM-YYYY for PDF receipts.
 */
export function formatReceiptDate(value: string | null | undefined): string {
  if (!value) return '—'
  return formatDate(value, 'UTC')
}
