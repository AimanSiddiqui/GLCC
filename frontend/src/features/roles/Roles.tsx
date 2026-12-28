import { queryOptions, useQuery } from '@tanstack/react-query'
import { api } from '../../shared/api/http'
import { resource } from '../../shared/api/resource'
import { EditorDialog, ListPage, useEditor, type EditorProps } from '../../shared/records'
import type { Permissions } from '../../shared/session'
import { Field } from '../../shared/ui'
import { AccessGrid, type Module } from './AccessGrid'
import './roles.css'

export type Role = {
  id: number
  name: string
  is_system: boolean
  permissions: Permissions
  member_count?: number
}
export const roles = resource<Role>('roles')
const modulesQuery = queryOptions({
  queryKey: ['permissions'], queryFn: () => api<Module[]>('permissions/'),
})

function Editor(props: EditorProps<Role>) {
  const { item } = props
  const modules = useQuery(modulesQuery)
  const editor = useEditor({
    ...props, resource: roles, module: 'users', noun: 'role',
    initial: { name: item?.name ?? '', permissions: item?.permissions ?? {} },
    canEdit: !item?.is_system, canDelete: !item?.is_system,
  })
  const { form, set, fields, edit } = editor
  return (
    <EditorDialog editor={editor} title={item ? 'Role' : 'New role'} error={fields.permissions}>
      <Field label="Name" autoFocus maxLength={60} value={form.name} disabled={!edit}
        error={fields.name} onChange={(e) => set({ name: e.target.value })} />
      {item?.is_system && <p className="hint">Admin always has full access and can't be changed.</p>}
      {modules.isError && <p className="error" role="alert">{modules.error.message}</p>}
      <AccessGrid modules={modules.data ?? []} value={form.permissions} disabled={!edit}
        onChange={(permissions) => set({ permissions })} />
    </EditorDialog>
  )
}

export const Roles = () => (
  <ListPage<Role> title="Roles" noun="role" module="users" resource={roles} name={(r) => r.name} Editor={Editor}
    columns={[
      { title: 'Name', width: '40%', cell: (r) => r.name },
      { title: 'Can use', width: '40%', cell: (r) => {
        const n = Object.keys(r.permissions).length
        return r.is_system ? 'Everything' : `${n} ${n === 1 ? 'area' : 'areas'}`
      } },
      { title: 'Users', width: '20%', cell: (r) => r.member_count },
    ]} />
)
