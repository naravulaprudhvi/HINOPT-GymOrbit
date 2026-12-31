import { buildCsp } from './lib/csp.mjs'

const config = {
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    const fallbackCsp = buildCsp(process.env.NODE_ENV, process.env.NEXT_PUBLIC_SUPABASE_URL, {
      vercelEnv: process.env.VERCEL_ENV,
    })
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
        ]
      },
      {
        source: '/offline.html',
        headers: [
          { key: 'Content-Security-Policy', value: fallbackCsp },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
        ]
      },
      {
        source: '/robots.txt',
        headers: [
          { key: 'Content-Security-Policy', value: fallbackCsp },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
        ]
      },
      {
        source: '/sitemap.xml',
        headers: [
          { key: 'Content-Security-Policy', value: fallbackCsp },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
        ]
      },
      {
        source: '/api/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
          { key: 'Pragma', value: 'no-cache' },
          { key: 'Vary', value: 'Authorization, Cookie' },
        ]
      },
      {
        source: '/OneSignalSDKWorker.js',
        headers: [
          { key: 'Service-Worker-Allowed', value: '/onesignal/' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        ]
      }
    ]
  }
}
export default config
