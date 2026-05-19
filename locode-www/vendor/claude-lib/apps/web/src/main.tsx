import React from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.js'
import '@local/claude-code-agent-web-ui/styles.css'

createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
