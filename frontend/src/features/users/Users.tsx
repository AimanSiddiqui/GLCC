import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { EditorDialog, ListPage, useEditor, type EditorProps } from '../../shared/records'
import { Field, Pill, Select } from '../../shared/ui'
import { departments } from '../departments'
import { roles } from '../roles'
import { members, type Member } from './api'
import { ResetPassword } from './ResetPassword'

function Editor(props: EditorProps<Member>) {
  const { item } = props
  const roleList = useQuery(roles.all())
  const departmentList = useQuery(departments.all())
  const [resetting, setResetting] = useState(false)
  const editor = useEditor({
    ...props, resource: members, module: 'users', noun: 'user', canDelete: !item?.is_self,
    initial: {
      name: item?.name ?? '', email: item?.email ?? '', password: '',
      role: item ? String(item.role) : '', department: item?.department ? String(item.department) : '',
      is_active: item?.is_active ?? true,
    },
    toBody: ({ email, password, ...form }) => ({
      ...form, role: Number(form.role) || null, department: Number(form.department) || null,
      ...(!item && { email, password }),
    }),
  })
  const { form, set, fields, edit } = editor
  if (resetting && item) return <ResetPassword {...props} item={item} />
  return (
    <EditorDialog editor={editor} title={item ? 'User' : 'New user'}
      error={editor.error || (roleList.error ?? departmentList.error)?.message}>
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
          {item && !roleList.data && <option value={item.role}>{item.role_name}</option>}
          {roleList.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
        <Select label="Department" value={form.department} disabled={!edit}
          error={fields.department} onChange={(e) => set({ department: e.target.value })}>
          <option value="">None</option>
          {item?.department && !departmentList.data && (
            <option value={item.department}>{item.department_name}</option>
          )}
          {departmentList.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
      </div>
      {item && <label className="check"><input type="checkbox" checked={form.is_active}
        disabled={!edit || item.is_self}
        onChange={(e) => set({ is_active: e.target.checked })} />Can sign in</label>}
      {item && edit && !item.is_self && (
        <button type="button" className="link" onClick={() => setResetting(true)}>Reset password</button>
      )}
    </EditorDialog>
  )
}

export const Users = () => (
  <ListPage<Member> title="Users" noun="user" module="users" resource={members} name={(m) => m.name} Editor={Editor}
    columns={[
      { title: 'Name', width: '26%', cell: (m) => m.name },
      { title: 'Email', width: '32%', cell: (m) => m.email },
      { title: 'Role', width: '16%', cell: (m) => m.role_name },
      { title: 'Department', width: '15%', cell: (m) => m.department_name ?? '–' },
      { title: 'Status', width: '11%', cell: (m) => (
        <Pill on={m.is_active}>{m.is_active ? 'Active' : 'Off'}</Pill>
      ) },
    ]} />
)
