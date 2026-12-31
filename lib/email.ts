const COMMON_TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'iclod.com': 'icloud.com',
  'icloud.co': 'icloud.com',
  'protonmal.com': 'protonmail.com',
}

export interface EmailValidationResult {
  valid: boolean
  normalized: string
  error?: string
  suggestion?: string
}

export function normalizeEmail(raw: string): string {
  return String(raw ?? '').trim().toLowerCase()
}

export function validateEmail(raw: string): EmailValidationResult {
  const normalized = normalizeEmail(raw)
  if (!normalized) {
    return { valid: false, normalized, error: 'Email address is required.' }
  }
  if (normalized.length > 254) {
    return { valid: false, normalized, error: 'Email address is too long.' }
  }
  const parts = normalized.split('@')
  if (parts.length !== 2) {
    return { valid: false, normalized, error: 'Enter a valid email address.' }
  }
  const [local, domain] = parts
  if (!local || local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return { valid: false, normalized, error: 'Enter a valid email address.' }
  }
  if (!domain || !domain.includes('.') || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return { valid: false, normalized, error: 'Enter a valid email domain.' }
  }
  const emailPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}$/i
  if (!emailPattern.test(normalized)) {
    return { valid: false, normalized, error: 'Enter a valid email address.' }
  }
  const suggestedDomain = COMMON_TYPOS[domain]
  if (suggestedDomain) {
    return {
      valid: true,
      normalized,
      suggestion: `${local}@${suggestedDomain}`,
    }
  }
  return { valid: true, normalized }
}

export function validateStrongPassword(password: string): string | null {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.'
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.'
  }
  const hasLetter = /[a-zA-Z]/.test(password)
  const hasNumber = /\d/.test(password)
  if (!hasLetter || !hasNumber) {
    return 'Password must include both letters and numbers.'
  }
  return null
}
