import { NextRequest, NextResponse } from 'next/server'
import { buildCsp } from './lib/csp.mjs'

export function proxy(request: NextRequest) {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  const nonce = btoa(String.fromCharCode(...bytes))

  const csp = buildCsp(process.env.NODE_ENV, process.env.NEXT_PUBLIC_SUPABASE_URL, {
    nonce,
    vercelEnv: process.env.VERCEL_ENV,
  })

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('Content-Security-Policy', csp)

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  })
  response.headers.set('Content-Security-Policy', csp)

  if (request.nextUrl.pathname.startsWith('/api/')) {
    response.headers.set('Cache-Control', 'private, no-store, max-age=0')
    response.headers.set('Pragma', 'no-cache')
    response.headers.set('Vary', 'Authorization, Cookie')
  }

  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw.js|OneSignalSDKWorker.js|manifest.webmanifest|icon-192.png|icon-512.png|offline.html|robots.txt|sitemap.xml).*)',
  ],
}
