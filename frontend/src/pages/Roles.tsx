import { useQuery } from '@tanstack/react-query'
import { useState, type KeyboardEvent } from 'react'
import { api, type Action, type Module, type Permissions, type Role } from '../api'
import { useSession } from '../session'
import { Dialog, Field, Form, useSubmit } from '../ui'
import { EditorButtons, ListPage, type EditorProps } from './ListPage'

const ACTIONS: Action[] = ['read', 'write', 'delete', 'post']
const LABEL = { read: 'Read', write: 'Write', delete: 'Delete', post: 'Post' }

/** Read is the base of every module: other actions add it, removing it clears them. */
export function toggle(all: Permissions, module: string, action: Action): Permissions {
  const now = all[module] ?? []
  const next = now.includes(action)
    ? action === 'read' ? [] : now.filter((a) => a !== action)
    : [...new Set<Action>(['read', ...now, action])]
  return { ...all, [module]: next }
}

const STEP: Record<string, [number, number]> = {
  ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
}
function moveInGrid(e: KeyboardEvent<HTMLTableElement>) {
  const step = STEP[e.key]
  const at = (e.target as HTMLElement).dataset?.at?.split('-').map(Number)
  if (!step || !at) return
  e.preventDefault()
  let [row, column] = at as [number, number]
  // Skip the gaps where a module has no such action.
  for (let i = 0; i < 10; i++) {
    row += step[0]; column += step[1]
    const box = e.currentTarget.querySelector<HTMLElement>(`[data-at="${row}-${column}"]`)
    if (box) return box.focus()
  }
}

function Editor({ item, onClose, onDone }: EditorProps<Role>) {
  const { can } = useSession()
  const modules = useQuery({ queryKey: ['permissions'], queryFn: () => api<Module[]>('permissions/') })
  const [name, setName] = useState(item?.name ?? '')
  const [permissions, setPermissions] = useState<Permissions>(item?.permissions ?? {})
  const { busy, error, fields, run } = useSubmit()
  const edit = can('users', 'write') && !item?.is_system
  const save = () => edit && run(async () => {
    await api(item ? `roles/${item.id}/` : 'roles/', item ? 'PATCH' : 'POST', { name, permissions })
    onDone(item ? 'Role saved' : 'Role added')
  })
  const remove = () => run(async () => {
    await api(`roles/${item!.id}/`, 'DELETE')
    onDone('Role deleted', true)
  })
  return (
    <Dialog title={item ? 'Role' : 'New role'} onClose={onClose}>
      <Form onSubmit={save} submit="Save role">
        <Field label="Name" autoFocus maxLength={60} value={name} disabled={!edit}
          error={fields.name} onChange={(e) => setName(e.target.value)} />
        {item?.is_system && <p className="hint">Admin always has full access and can't be changed.</p>}
        {modules.isError && <p className="error" role="alert">{modules.error.message}</p>}
        <table className="matrix" onKeyDown={moveInGrid}>
          <thead><tr><th scope="col">Access to</th>
            {ACTIONS.map((a) => <th key={a} scope="col">{LABEL[a]}</th>)}</tr></thead>
          <tbody>{modules.data?.map((m, row) => (
            <tr key={m.module}><th scope="row">{m.label}</th>
              {ACTIONS.map((a, column) => (
                <td key={a}>{m.actions.includes(a) && (
                  <label><input type="checkbox" data-at={`${row}-${column}`} disabled={!edit}
                    aria-label={`${LABEL[a]} ${m.label}`}
                    checked={permissions[m.module]?.includes(a) ?? false}
                    onChange={() => setPermissions((p) => toggle(p, m.module, a))} /></label>
                )}</td>
              ))}
            </tr>
          ))}</tbody>
        </table>
        {(error || fields.permissions) && (
          <p className="error" role="alert">{fields.permissions ?? error}</p>
        )}
        <EditorButtons canSave={edit} canDelete={!!item && !item.is_system && can('users', 'delete')}
          busy={busy} saveLabel="Save" onDelete={remove} onClose={onClose} />
      </Form>
    </Dialog>
  )
}

export const Roles = () => (
  <ListPage<Role> title="Roles" noun="role" module="users" path="roles" name={(r) => r.name} Editor={Editor}
    columns={[
      { title: 'Name', width: '40%', cell: (r) => r.name },
      { title: 'Can use', width: '40%', cell: (r) => {
        const n = Object.keys(r.permissions).length
        return r.is_system ? 'Everything' : `${n} ${n === 1 ? 'area' : 'areas'}`
      } },
      { title: 'Users', width: '20%', cell: (r) => r.member_count },
    ]} />
)
