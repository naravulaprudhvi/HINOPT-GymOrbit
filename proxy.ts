import { NextRequest, NextResponse } from 'next/server'
import { buildCsp } from './lib/csp.mjs'
import { isAllowedOrigin, mobileCorsHeaders } from './lib/cors'

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname
  const isApi = pathname.startsWith('/api/')
  const origin = request.headers.get('origin')

  if (isApi && request.method === 'OPTIONS') {
    if (!isAllowedOrigin(origin, request.nextUrl.origin)) {
      return new NextResponse(null, {
        status: 403,
        headers: { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Origin' },
      })
    }
    const cors = mobileCorsHeaders(origin)
    return new NextResponse(null, {
      status: 204,
      headers: {
        ...cors,
        'Cache-Control': 'private, no-store, max-age=0',
        Pragma: 'no-cache',
      },
    })
  }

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
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('Referrer-Policy', 'no-referrer')

  const isStaticPublic = /\.(?:png|jpg|jpeg|svg|webp|ico|webmanifest|css|js|woff2?)$/i.test(pathname)
  if (isApi) {
    response.headers.set('Cache-Control', 'private, no-store, max-age=0')
    response.headers.set('Pragma', 'no-cache')
    response.headers.set('Vary', 'Origin, Authorization, Cookie')
    const cors = mobileCorsHeaders(origin)
    for (const [k, v] of Object.entries(cors)) {
      response.headers.set(k, v)
    }
  } else if (!isStaticPublic) {
    response.headers.set('Cache-Control', 'private, no-store, max-age=0, must-revalidate')
    response.headers.set('Pragma', 'no-cache')
  }

  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw.js|OneSignalSDKWorker.js|manifest.webmanifest|icon-192.png|icon-512.png).*)',
  ],
}
