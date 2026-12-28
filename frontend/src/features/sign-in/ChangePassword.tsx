import { useState } from 'react'
import { api } from '../../shared/api/http'
import { Dialog, Field, Form, FormButtons, useSubmit, useToast } from '../../shared/ui'

export function ChangePassword({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const { busy, error, fields, run } = useSubmit({ refresh: false })
  const save = () => run(() => api('auth/password/', 'POST', { current, password }), () => {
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
        <FormButtons busy={busy} saveLabel="Change password" onClose={onClose} />
      </Form>
    </Dialog>
  )
}
