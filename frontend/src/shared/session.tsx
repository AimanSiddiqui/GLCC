import { queryOptions, useQuery } from '@tanstack/react-query'
import { createContext, useContext, type ReactNode } from 'react'
import { api } from './api/http'

export type Action = 'read' | 'write' | 'delete' | 'post'
export type Permissions = Record<string, Action[]>
export type SignedIn = {
  authenticated: true
  user: { name: string; email: string }
  organization: { name: string; base_currency: string }
  role: string
  permissions: Permissions
}
export type Session = { authenticated: false } | SignedIn

export const sessionQuery = queryOptions({
  queryKey: ['session'], queryFn: () => api<Session>('auth/session/'),
})
export const useSessionQuery = () => useQuery(sessionQuery)

const Context = createContext<SignedIn | null>(null)
export const SessionProvider = ({ value, children }: { value: SignedIn; children: ReactNode }) => (
  <Context.Provider value={value}>{children}</Context.Provider>
)

export function useSession() {
  const session = useContext(Context)
  if (!session) throw new Error('useSession needs a signed-in user')
  // Only hides what the user can't use. The server makes the real decision.
  const can = (module: string, action: Action) =>
    session.permissions[module]?.includes(action) ?? false
  return { ...session, can }
}
