import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, type ReactNode } from 'react'
import { api, type Action, type Session } from './api'

export const SESSION = ['session']
export const useSessionQuery = () =>
  useQuery({ queryKey: SESSION, queryFn: () => api<Session>('auth/session/') })

type SignedIn = Extract<Session, { authenticated: true }>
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
