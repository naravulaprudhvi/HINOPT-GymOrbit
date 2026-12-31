export const MOBILE_ORIGINS: ReadonlySet<string> = new Set([
  'https://localhost',
  'capacitor://localhost',
])

export function isAllowedMobileOrigin(origin: string | null | undefined): origin is string {
  if (!origin) return false
  return MOBILE_ORIGINS.has(origin)
}

export function isAllowedOrigin(
  origin: string | null | undefined,
  requestOrigin: string,
  appOrigin = process.env.APP_ORIGIN,
): boolean {
  if (!origin) return true
  if (origin === requestOrigin) return true
  if (appOrigin && origin === appOrigin) return true
  return isAllowedMobileOrigin(origin)
}

export function mobileCorsHeaders(origin: string | null | undefined): Record<string, string> {
  if (!isAllowedMobileOrigin(origin)) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin, Authorization, Cookie',
  }
}
