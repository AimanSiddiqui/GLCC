import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, type Session } from '../api'
import { SESSION } from '../session'
import { Field, Form, useSubmit } from '../ui'

export function Login() {
  const client = useQueryClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { busy, error, run } = useSubmit()
  const signIn = () => run(async () => {
    const session = await api<Session>('auth/login/', 'POST', { email, password })
    client.setQueryData(SESSION, session)
  })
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
