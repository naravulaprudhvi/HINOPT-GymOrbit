import {buildCsp} from './lib/csp.mjs'

const config = {
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    const csp = buildCsp(process.env.NODE_ENV, process.env.NEXT_PUBLIC_SUPABASE_URL)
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
