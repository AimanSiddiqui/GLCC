import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router'
import { api } from './api'
import { Accounts } from './pages/Accounts'
import { Audit } from './pages/Audit'
import { Departments, VoucherTypes } from './pages/CodeName'
import { EditorButtons } from './pages/ListPage'
import { Login } from './pages/Login'
import { Overview } from './pages/Overview'
import { Periods } from './pages/Periods'
import { Reports } from './pages/Reports'
import { Roles } from './pages/Roles'
import { Users } from './pages/Users'
import { VoucherPage } from './pages/Voucher'
import { Vouchers } from './pages/Vouchers'
import { SESSION, SessionProvider, useSession, useSessionQuery } from './session'
import { Dialog, Field, Form, Icon, useSubmit, useToast } from './ui'

// Each screen names the module that guards it. Alt+1 to Alt+9 and Alt+0 follow this order.
const SCREENS = [
  { path: '/overview', label: 'Overview', icon: 'overview', module: 'reports', Screen: Overview },
  { path: '/vouchers', label: 'Vouchers', icon: 'vouchers', module: 'vouchers', Screen: Vouchers },
  { path: '/accounts', label: 'Accounts', icon: 'accounts', module: 'accounts', Screen: Accounts },
  { path: '/voucher-types', label: 'Voucher types', icon: 'types', module: 'voucher_types', Screen: VoucherTypes },
  { path: '/periods', label: 'Fiscal periods', icon: 'periods', module: 'periods', Screen: Periods },
  { path: '/reports', label: 'Reports', icon: 'reports', module: 'reports', Screen: Reports },
  { path: '/audit', label: 'Audit log', icon: 'audit', module: 'audit', Screen: Audit },
  { path: '/users', label: 'Users', icon: 'users', module: 'users', Screen: Users },
  { path: '/roles', label: 'Roles', icon: 'roles', module: 'users', Screen: Roles },
  { path: '/departments', label: 'Departments', icon: 'departments', module: 'users', Screen: Departments },
] as const

function ChangePassword({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const { busy, error, fields, run } = useSubmit()
  const save = () => run(async () => {
    await api('auth/password/', 'POST', { current, password })
    toast('Password changed')
    onClose()
  })
  return (
    <Dialog title="Change password" onClose={onClose}>
      <Form onSubmit={save} submit="Change password">
        <Field label="Current password" type="password" autoComplete="current-password" autoFocus
          value={current} error={fields.current} onChange={(e) => setCurrent(e.target.value)} />
        <Field label="New password" type="password" autoComplete="new-password"
          value={password} error={fields.password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <EditorButtons canSave canDelete={false} busy={busy} saveLabel="Change password"
          onDelete={() => {}} onClose={onClose} />
      </Form>
    </Dialog>
  )
}

function Shell() {
  const session = useSession()
  const client = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()
  const [changing, setChanging] = useState(false)
  const screens = SCREENS.filter((s) => session.can(s.module, 'read'))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const screen = e.altKey && !e.ctrlKey && /^[0-9]$/.test(e.key) && screens[(Number(e.key) + 9) % 10]
      if (!screen || document.querySelector('dialog[open]')) return
      e.preventDefault()
      navigate(screen.path)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const signOut = async () => {
    try {
      await api('auth/logout/', 'POST')
    } catch (e) {
      return toast((e as Error).message)
    }
    // Drop everything the last user loaded before anyone else signs in.
    client.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION[0] })
    client.setQueryData(SESSION, { authenticated: false })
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
        <Routes>
          {screens.map((s) => <Route key={s.path} path={s.path} element={<s.Screen />} />)}
          {session.can('vouchers', 'read') && <Route path="/vouchers/:id" element={<VoucherPage />} />}
          <Route path="*" element={screens[0] ? <Navigate to={screens[0].path} replace /> : (
            <div className="page"><header><h1>Welcome, {session.user.name}</h1></header>
              <p>Your role has no screens yet. Ask an administrator for access.</p>
            </div>
          )} />
        </Routes>
      </main>
      {changing && <ChangePassword onClose={() => setChanging(false)} />}
    </div>
  )
}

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
