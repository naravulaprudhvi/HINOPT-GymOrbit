import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

function readEnvFile(path) {
  const map = {}
  if (!existsSync(path)) return map
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx <= 0) continue
    map[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '')
  }
  return map
}

const rootEnv = readEnvFile(resolve(process.cwd(), '..', '.env.local'))
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || rootEnv.NEXT_PUBLIC_SUPABASE_URL || 'https://nikvnbzekwhcqgoshudo.supabase.co'
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || rootEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
const apiBase = process.env.GYMORBIT_API_BASE || 'https://hinopt-gymorbit.vercel.app'
const oneSignalAppId = process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID || rootEnv.NEXT_PUBLIC_ONESIGNAL_APP_ID || ''

const out = `window.GYMORBIT_CONFIG = ${JSON.stringify({ supabaseUrl, supabaseAnonKey, apiBase, oneSignalAppId })};\n`
writeFileSync(resolve(process.cwd(), 'www', 'runtime-config.js'), out, 'utf8')
console.log('Wrote www/runtime-config.js', { supabaseUrl, hasAnonKey: Boolean(supabaseAnonKey), apiBase, hasOneSignalAppId: Boolean(oneSignalAppId) })
