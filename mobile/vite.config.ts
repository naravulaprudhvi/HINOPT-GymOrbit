import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      '@': resolve(__dirname, '..'),
      'next/image': resolve(__dirname, 'src/next-image-shim.tsx'),
    },
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    'process.env.NEXT_PUBLIC_MANUAL_WHATSAPP': JSON.stringify('true'),
    'process.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(process.env.NEXT_PUBLIC_SUPABASE_URL || ''),
    'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': JSON.stringify(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''),
    'process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(''),
    'process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY': JSON.stringify(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''),
    'process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID': JSON.stringify(process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID || ''),
    'process.env.NEXT_PUBLIC_WA_ASSISTANT_E164': JSON.stringify(process.env.NEXT_PUBLIC_WA_ASSISTANT_E164 || ''),
  },
  build: {
    outDir: 'www',
    emptyOutDir: false,
    sourcemap: false,
    target: 'es2020',
  },
})
