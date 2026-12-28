import '@fontsource-variable/figtree'
// First, so that the styles of a feature can build on these.
import './shared/base.css'
import './shared/shared.css'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { App } from './app/App'
import { createClient } from './app/client'
import { ToastProvider } from './shared/ui'

// A data router, because only that can ask before leaving an unsaved voucher.
const router = createBrowserRouter([{ path: '*', element: <App /> }])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={createClient()}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)
