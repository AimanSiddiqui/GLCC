import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api, type Department, type Member, type Page, type Role } from '../api'
import { useSession } from '../session'
import { Dialog, Field, Form, Select, useSubmit } from '../ui'
import { EditorButtons, ListPage, type EditorProps } from './ListPage'

const useAll = <T,>(path: string) =>
  useQuery({ queryKey: [path, 'all'], queryFn: () => api<Page<T>>(`${path}/?page_size=200`) })

function ResetPassword({ item, onClose, onDone }: EditorProps<Member> & { item: Member }) {
  const [password, setPassword] = useState('')
  const { busy, error, fields, run } = useSubmit()
  const save = () => run(async () => {
    await api(`members/${item.id}/password/`, 'POST', { password })
    onDone('Password reset')
  })
  return (
    <Dialog title={`Reset password for ${item.name}`} onClose={onClose}>
      <Form onSubmit={save} submit="Reset password">
        <Field label="New password" type="password" autoComplete="new-password" autoFocus
          value={password} error={fields.password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <EditorButtons canSave canDelete={false} busy={busy} saveLabel="Reset password"
          onDelete={() => {}} onClose={onClose} />
      </Form>
    </Dialog>
  )
}

function Editor({ item, onClose, onDone }: EditorProps<Member>) {
  const { can } = useSession()
  const roles = useAll<Role>('roles')
  const departments = useAll<Department>('departments')
  const [form, setForm] = useState({
    name: item?.name ?? '', email: item?.email ?? '', password: '',
    role: item ? String(item.role) : '', department: item?.department ? String(item.department) : '',
    is_active: item?.is_active ?? true,
  })
  const [resetting, setResetting] = useState(false)
  const { busy, error, fields, run } = useSubmit()
  const edit = can('users', 'write')
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }))
  const save = () => edit && run(async () => {
    const { password, email, ...rest } = form
    const body = {
      ...rest, role: Number(form.role) || null, department: Number(form.department) || null,
      ...(!item && { email, password }),
    }
    await api(item ? `members/${item.id}/` : 'members/', item ? 'PATCH' : 'POST', body)
    onDone(item ? 'User saved' : 'User added')
  })
  const remove = () => run(async () => {
    await api(`members/${item!.id}/`, 'DELETE')
    onDone('User deleted', true)
  })
  if (resetting && item) return <ResetPassword item={item} onClose={onClose} onDone={onDone} />
  const loadError = roles.error ?? departments.error
  return (
    <Dialog title={item ? 'User' : 'New user'} onClose={onClose}>
      <Form onSubmit={save} submit="Save user">
        <Field label="Name" autoFocus maxLength={120} value={form.name} disabled={!edit}
          error={fields.name} onChange={(e) => set({ name: e.target.value })} />
        <Field label="Email" type="email" value={form.email} disabled={!edit || !!item}
          error={fields.email} onChange={(e) => set({ email: e.target.value })} />
        {!item && <Field label="Password" type="password" autoComplete="new-password"
          value={form.password} error={fields.password}
          onChange={(e) => set({ password: e.target.value })} />}
        <div className="pair">
          <Select label="Role" value={form.role} disabled={!edit || item?.is_self} error={fields.role}
            onChange={(e) => set({ role: e.target.value })}>
            <option value="">Choose a role</option>
            {item && !roles.data && <option value={item.role}>{item.role_name}</option>}
            {roles.data?.results.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
          <Select label="Department" value={form.department} disabled={!edit}
            error={fields.department} onChange={(e) => set({ department: e.target.value })}>
            <option value="">None</option>
            {item?.department && !departments.data && (
              <option value={item.department}>{item.department_name}</option>
            )}
            {departments.data?.results.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </div>
        {item && <label className="check"><input type="checkbox" checked={form.is_active}
          disabled={!edit || item.is_self}
          onChange={(e) => set({ is_active: e.target.checked })} />Can sign in</label>}
        {item && edit && !item.is_self && (
          <button type="button" className="link" onClick={() => setResetting(true)}>Reset password</button>
        )}
        {(error || loadError) && <p className="error" role="alert">{error || loadError?.message}</p>}
        <EditorButtons canSave={edit} canDelete={!!item && !item.is_self && can('users', 'delete')}
          busy={busy} saveLabel="Save" onDelete={remove} onClose={onClose} />
      </Form>
    </Dialog>
  )
}

export const Users = () => (
  <ListPage<Member> title="Users" noun="user" module="users" path="members" name={(m) => m.name} Editor={Editor}
    columns={[
      { title: 'Name', width: '26%', cell: (m) => m.name },
      { title: 'Email', width: '32%', cell: (m) => m.email },
      { title: 'Role', width: '16%', cell: (m) => m.role_name },
      { title: 'Department', width: '15%', cell: (m) => m.department_name ?? '–' },
      { title: 'Status', width: '11%', cell: (m) => (
        <span className={m.is_active ? 'pill on' : 'pill'}>{m.is_active ? 'Active' : 'Off'}</span>
      ) },
    ]} />
)
