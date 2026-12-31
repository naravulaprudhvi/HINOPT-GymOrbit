import type { CapacitorConfig } from '@capacitor/cli'

const serverUrl = process.env.GYMORBIT_SERVER_URL || 'https://hinopt-gymorbit.vercel.app'

const config: CapacitorConfig = {
  appId: 'com.hinopt.gymorbit',
  appName: 'Hinopt GymOrbit',
  webDir: 'www',
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://'),
    errorPath: 'offline.html',
    allowNavigation: [
      'hinopt-gymorbit.vercel.app',
      '*.supabase.co',
      'wa.me',
    ],
  },
  android: {
    backgroundColor: '#12332a',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    backgroundColor: '#12332a',
    contentInset: 'automatic',
    scheme: 'HinoptGymOrbit',
    scrollEnabled: true,
  },
  plugins: {
    App: {
      disableBackButtonHandler: false,
    },
  },
}

export default config
