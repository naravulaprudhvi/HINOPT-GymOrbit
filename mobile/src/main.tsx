import React from 'react'
import { createRoot } from 'react-dom/client'
import '../../app/style.css'
import Workspace from '../../components/Workspace'

const container = document.getElementById('root')
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <Workspace />
    </React.StrictMode>,
  )
}
