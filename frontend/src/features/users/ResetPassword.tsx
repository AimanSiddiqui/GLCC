import { useState } from 'react'
import type { EditorProps } from '../../shared/records'
import { Dialog, Field, Form, FormButtons, useSubmit } from '../../shared/ui'
import { members, type Member } from './api'

export function ResetPassword({ item, onClose, onDone }: EditorProps<Member> & { item: Member }) {
  const [password, setPassword] = useState('')
  const { busy, error, fields, run } = useSubmit()
  const save = () => run(
    () => members.act(item.id, 'password', { password }), () => onDone('Password reset'),
  )
  return (
    <Dialog title={`Reset password for ${item.name}`} onClose={onClose}>
      <Form onSubmit={save} submit="Reset password">
        <Field label="New password" type="password" autoComplete="new-password" autoFocus
          value={password} error={fields.password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <FormButtons busy={busy} saveLabel="Reset password" onClose={onClose} />
      </Form>
    </Dialog>
  )
}
