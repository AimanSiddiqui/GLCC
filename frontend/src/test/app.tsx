/** The whole app against a pretend server. Tests fill in `replies` and read `sent`. */
import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { App } from '../app/App'
import { createClient } from '../app/client'
import type { Permissions } from '../shared/session'
import { ToastProvider } from '../shared/ui'

type Replies = Record<string, [status: number, body: unknown]>
/** By method and path, such as "GET accounts/". Anything else answers 404. */
export const replies: Replies = {}
export const sent: { key: string; url: string; body: any }[] = []
export const bodyOf = (key: string) => sent.findLast((s) => s.key === key)?.body
export const list = (results: unknown[]) => ({ count: results.length, results })

export const session = (permissions: Permissions) => ({
  authenticated: true, user: { name: 'Ada', email: 'ada@x.test' },
  organization: { name: 'Acme', base_currency: 'USD' }, role: 'Admin', permissions,
})

beforeEach(() => {
  sent.length = 0
  for (const key of Object.keys(replies)) delete replies[key]
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const key = `${init.method} ${url.replace('/api/', '').split('?')[0]}`
    sent.push({ key, url, body: init.body ? JSON.parse(init.body as string) : undefined })
    const [status, body] = replies[key] ?? [404, { detail: `No reply for ${key}` }]
    return new Response(status === 204 ? null : JSON.stringify(body), { status })
  })
})

/** Opens the app at `path`, signed in with this access unless `more` says otherwise. */
export function start(path: string, permissions: Permissions, more: Replies = {}) {
  Object.assign(replies, { 'GET auth/session/': [200, session(permissions)], ...more })
  render(
    <QueryClientProvider client={createClient()}><ToastProvider><RouterProvider router={
      createMemoryRouter([{ path: '*', element: <App /> }], { initialEntries: [path] })
    } /></ToastProvider></QueryClientProvider>,
  )
  return userEvent.setup()
}

export const choices = () =>
  screen.getAllByRole('option').filter((o) => o.closest('[role=listbox]')).map((o) => o.textContent)
