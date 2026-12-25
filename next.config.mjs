let supaOrigin = ''
let supaWs = ''
try {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
    const u = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL)
    supaOrigin = u.origin
    supaWs = (u.protocol === 'https:' ? 'wss://' : 'ws://') + u.host
  }
} catch {}
const connectSrc = ["'self'", supaOrigin, supaWs, 'https://*.supabase.co', 'wss://*.supabase.co'].filter(Boolean).join(' ')
const imgSrc = ["'self'", 'data:', 'blob:', supaOrigin, 'https://*.supabase.co'].filter(Boolean).join(' ')
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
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
const config = {
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
          { key: 'Content-Security-Policy', value: csp }
        ]
      },
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] }
    ]
  }
}
export default config
