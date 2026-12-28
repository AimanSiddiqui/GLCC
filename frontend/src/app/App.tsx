import { Login } from '../features/sign-in'
import { SessionProvider, useSessionQuery } from '../shared/session'
import { Shell } from './Shell'

export function App() {
  const session = useSessionQuery()
  if (session.isPending) return <p className="empty">Loading…</p>
  if (!session.data) return (
    <main className="login"><div className="sheet">
      <p className="error" role="alert">{session.error?.message}</p>
      <button type="button" className="primary" onClick={() => session.refetch()}>Try again</button>
    </div></main>
  )
  if (!session.data.authenticated) return <Login />
  return <SessionProvider value={session.data}><Shell /></SessionProvider>
}
