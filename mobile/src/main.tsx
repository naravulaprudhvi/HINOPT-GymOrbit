import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/manrope'
import '../../app/style.css'
import Workspace from '../../components/Workspace'
import { initOneSignalNative } from './onesignal-native'

initOneSignalNative()

const container = document.getElementById('root')
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <Workspace />
    </React.StrictMode>,
  )
}
