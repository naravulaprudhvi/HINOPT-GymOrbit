export function buildCsp(nodeEnv = process.env.NODE_ENV, supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  let supaOrigin = ''
  let supaWs = ''
  try {
    if (supabaseUrl) {
      const u = new URL(supabaseUrl)
      const isLoopback = ['127.0.0.1', 'localhost'].includes(u.hostname)
      if (nodeEnv === 'development' || !isLoopback) {
        supaOrigin = u.origin
        supaWs = (u.protocol === 'https:' ? 'wss://' : 'ws://') + u.host
      }
    }
  } catch {}
  const connectSrc = ["'self'", supaOrigin, supaWs, 'https://*.supabase.co', 'wss://*.supabase.co'].filter(Boolean).join(' ')
  const imgSrc = ["'self'", 'data:', 'blob:', supaOrigin, 'https://*.supabase.co'].filter(Boolean).join(' ')
  const scriptSrc = nodeEnv === 'development'
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : "script-src 'self' 'unsafe-inline'"
  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src " + imgSrc,
    "font-src 'self' data:",
    "connect-src " + connectSrc,
    "media-src 'self' blob:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'"
  ].join('; ')
}
