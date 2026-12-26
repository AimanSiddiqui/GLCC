import { useState } from 'react'
import { api, type Department } from '../api'
import { useSession } from '../session'
import { Dialog, Field, Form, useSubmit } from '../ui'
import { EditorButtons, ListPage, type EditorProps } from './ListPage'

function Editor({ item, onClose, onDone }: EditorProps<Department>) {
  const { can } = useSession()
  const [code, setCode] = useState(item?.code ?? '')
  const [name, setName] = useState(item?.name ?? '')
  const { busy, error, fields, run } = useSubmit()
  const edit = can('users', 'write')
  const save = () => edit && run(async () => {
    await api(item ? `departments/${item.id}/` : 'departments/', item ? 'PATCH' : 'POST', { code, name })
    onDone(item ? 'Department saved' : 'Department added')
  })
  const remove = () => run(async () => {
    await api(`departments/${item!.id}/`, 'DELETE')
    onDone('Department deleted')
  })
  return (
    <Dialog title={item ? 'Department' : 'New department'} onClose={onClose}>
      <Form onSubmit={save} submit="Save department">
        <Field label="Code" autoFocus maxLength={20} value={code} disabled={!edit}
          error={fields.code} onChange={(e) => setCode(e.target.value)} />
        <Field label="Name" maxLength={120} value={name} disabled={!edit}
          error={fields.name} onChange={(e) => setName(e.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <EditorButtons canSave={edit} canDelete={!!item && can('users', 'delete')} busy={busy}
          saveLabel="Save" onDelete={remove} onClose={onClose} />
      </Form>
    </Dialog>
  )
}

export const Departments = () => (
  <ListPage<Department> title="Departments" noun="department" path="departments"
    name={(d) => d.name} Editor={Editor} columns={[
      { title: 'Code', width: '20%', cell: (d) => d.code },
      { title: 'Name', width: '55%', cell: (d) => d.name },
      { title: 'Users', width: '25%', cell: (d) => d.member_count },
    ]} />
)
