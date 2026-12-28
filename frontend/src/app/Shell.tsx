import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router'
import { ChangePassword } from '../features/sign-in'
import { api } from '../shared/api/http'
import { sessionQuery, useSession } from '../shared/session'
import { dialogIsOpen, ErrorBoundary, Icon, useToast, useWindowKeys } from '../shared/ui'
import { SCREENS } from './screens'
import './shell.css'

/** The menu, and the screens this user may open. */
export function Shell() {
  const session = useSession()
  const client = useQueryClient()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const toast = useToast()
  const [changing, setChanging] = useState(false)
  const screens = SCREENS.filter((s) => session.can(s.module, 'read'))

  useWindowKeys((e) => {
    const screen = e.altKey && !e.ctrlKey && /^[0-9]$/.test(e.key) && screens[(Number(e.key) + 9) % 10]
    if (!screen || dialogIsOpen()) return
    e.preventDefault()
    navigate(screen.path)
  })

  const signOut = async () => {
    try {
      await api('auth/logout/', 'POST')
    } catch (e) {
      return toast((e as Error).message)
    }
    // Drop everything the last user loaded before anyone else signs in.
    client.removeQueries({ predicate: (q) => q.queryKey[0] !== sessionQuery.queryKey[0] })
    client.setQueryData(sessionQuery.queryKey, { authenticated: false })
  }

  return (
    <div className="shell">
      <nav aria-label="Main">
        <strong>Ledger</strong>
        {screens.map((s) => (
          <NavLink key={s.path} to={s.path}><Icon name={s.icon} />{s.label}</NavLink>
        ))}
        <div className="account">
          <b>{session.user.name}</b>
          <span>{session.role}, {session.organization.name}</span>
          <button type="button" onClick={() => setChanging(true)}>Change password</button>
          <button type="button" onClick={signOut}>Sign out</button>
        </div>
      </nav>
      <main>
        <ErrorBoundary key={pathname}>
          <Routes>
            {screens.flatMap((s) => [s, ...(s.pages ?? [])]).map(({ path, Page }) => (
              <Route key={path} path={path} element={<Page />} />
            ))}
            <Route path="*" element={screens[0] ? <Navigate to={screens[0].path} replace /> : (
              <div className="page"><header><h1>Welcome, {session.user.name}</h1></header>
                <p>Your role has no screens yet. Ask an administrator for access.</p>
              </div>
            )} />
          </Routes>
        </ErrorBoundary>
      </main>
      {changing && <ChangePassword onClose={() => setChanging(false)} />}
    </div>
  )
}
