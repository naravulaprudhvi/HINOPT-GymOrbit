import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.hinopt.gymorbit',
  appName: 'Hinopt GymOrbit',
  webDir: 'www',
  server: {
    // Bundled local app served from https://localhost (Android) / capacitor://localhost (iOS).
    // No remote server.url — UI launches instantaneously offline and connects only to authoritative APIs.
    androidScheme: 'https',
    iosScheme: 'capacitor',
    errorPath: 'offline.html',
    allowNavigation: [
      'localhost',
      '*.supabase.co',
      'hinopt-gymorbit.vercel.app',
    ],
  },
  android: {
    backgroundColor: '#102C25',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    backgroundColor: '#102C25',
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
