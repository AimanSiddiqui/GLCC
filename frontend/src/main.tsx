import '@fontsource-variable/figtree'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './App'
import { createClient } from './client'
import './styles.css'
import { ToastProvider } from './ui'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={createClient()}>
      <BrowserRouter><ToastProvider><App /></ToastProvider></BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
