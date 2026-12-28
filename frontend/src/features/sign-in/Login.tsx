import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../../shared/api/http'
import { sessionQuery, type Session } from '../../shared/session'
import { Field, Form, useSubmit } from '../../shared/ui'
import './sign-in.css'

export function Login() {
  const client = useQueryClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { busy, error, run } = useSubmit({ refresh: false })
  const signIn = () => run(
    () => api<Session>('auth/login/', 'POST', { email, password }),
    (session) => client.setQueryData(sessionQuery.queryKey, session),
  )
  return (
    <main className="login">
      <div className="sheet">
        <h1>Sign in to Ledger</h1>
        <Form onSubmit={signIn} submit="Sign in">
          <Field label="Email" type="email" autoComplete="username" autoFocus value={email}
            onChange={(e) => setEmail(e.target.value)} />
          <Field label="Password" type="password" autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} />
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" className="primary" disabled={busy}>Sign in</button>
        </Form>
      </div>
    </main>
  )
}
