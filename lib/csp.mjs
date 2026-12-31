function isLoopbackHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]'
}

export function buildCsp(
  nodeEnv = process.env.NODE_ENV,
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
  options = {},
) {
  const { nonce = '', vercelEnv = process.env.VERCEL_ENV } = options
  const isDev = nodeEnv === 'development'
  const isHostedProd = vercelEnv === 'production'

  let supaOrigin = ''
  let supaWs = ''
  try {
    if (supabaseUrl) {
      const u = new URL(supabaseUrl)
      if (!(isHostedProd && isLoopbackHost(u.hostname))) {
        supaOrigin = u.origin
        supaWs = (u.protocol === 'https:' ? 'wss://' : 'ws://') + u.host
      }
    }
  } catch {}

  const connectSrc = Array.from(
    new Set(["'self'", supaOrigin, supaWs, 'https://*.supabase.co', 'wss://*.supabase.co', 'https://api.onesignal.com', 'https://onesignal.com'].filter(Boolean)),
  ).join(' ')
  const imgSrc = Array.from(
    new Set(["'self'", 'data:', 'blob:', supaOrigin, 'https://*.supabase.co', 'https://cdn.onesignal.com'].filter(Boolean)),
  ).join(' ')

  const scriptSrc = isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.onesignal.com"
    : nonce
      ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://cdn.onesignal.com`
      : "script-src 'self' https://cdn.onesignal.com"

  const styleSrc = isDev
    ? ["style-src 'self' 'unsafe-inline'"]
    : nonce
      ? [
          `style-src 'self' 'nonce-${nonce}'`,
          `style-src-elem 'self' 'nonce-${nonce}'`,
          "style-src-attr 'unsafe-inline'",
        ]
      : [
          "style-src 'self'",
          "style-src-elem 'self'",
          "style-src-attr 'unsafe-inline'",
        ]

  return [
    "default-src 'self'",
    scriptSrc,
    ...styleSrc,
    'img-src ' + imgSrc,
    "font-src 'self' data:",
    'connect-src ' + connectSrc,
    "media-src 'self' blob:",
    "worker-src 'self' blob: https://cdn.onesignal.com",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
}
