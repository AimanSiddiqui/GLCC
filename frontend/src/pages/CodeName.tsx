import { useState } from 'react'
import { api, type Department, type VoucherType } from '../api'
import { useSession } from '../session'
import { Dialog, Field, Form, useSubmit } from '../ui'
import { EditorButtons, ListPage, type EditorProps } from './ListPage'

type Row = { id: number; code: string; name: string }

/** The form for records that are only a code and a name. */
function codeNameEditor(noun: string, module: string, path: string, codeLength: number, nameLength: number) {
  const label = noun[0]!.toUpperCase() + noun.slice(1)
  return function Editor({ item, onClose, onDone }: EditorProps<Row>) {
    const { can } = useSession()
    const [code, setCode] = useState(item?.code ?? '')
    const [name, setName] = useState(item?.name ?? '')
    const { busy, error, fields, run } = useSubmit()
    const edit = can(module, 'write')
    const save = () => edit && run(async () => {
      await api(item ? `${path}/${item.id}/` : `${path}/`, item ? 'PATCH' : 'POST', { code, name })
      onDone(item ? `${label} saved` : `${label} added`)
    })
    const remove = () => run(async () => {
      await api(`${path}/${item!.id}/`, 'DELETE')
      onDone(`${label} deleted`, true)
    })
    return (
      <Dialog title={item ? label : `New ${noun}`} onClose={onClose}>
        <Form onSubmit={save} submit={`Save ${noun}`}>
          <Field label="Code" autoFocus maxLength={codeLength} value={code} disabled={!edit}
            error={fields.code} onChange={(e) => setCode(e.target.value)} />
          <Field label="Name" maxLength={nameLength} value={name} disabled={!edit}
            error={fields.name} onChange={(e) => setName(e.target.value)} />
          {error && <p className="error" role="alert">{error}</p>}
          <EditorButtons canSave={edit} canDelete={!!item && can(module, 'delete')} busy={busy}
            saveLabel="Save" onDelete={remove} onClose={onClose} />
        </Form>
      </Dialog>
    )
  }
}

const DepartmentEditor = codeNameEditor('department', 'users', 'departments', 20, 120)
export const Departments = () => (
  <ListPage<Department> title="Departments" noun="department" module="users" path="departments"
    name={(d) => d.name} Editor={DepartmentEditor} columns={[
      { title: 'Code', width: '20%', cell: (d) => d.code },
      { title: 'Name', width: '55%', cell: (d) => d.name },
      { title: 'Users', width: '25%', cell: (d) => d.member_count },
    ]} />
)

const VoucherTypeEditor = codeNameEditor('voucher type', 'voucher_types', 'voucher-types', 10, 60)
export const VoucherTypes = () => (
  <ListPage<VoucherType> title="Voucher types" noun="voucher type" module="voucher_types"
    path="voucher-types" starter="Add the usual voucher types" name={(t) => t.name}
    Editor={VoucherTypeEditor} columns={[
      { title: 'Code', width: '20%', cell: (t) => t.code },
      { title: 'Name', width: '55%', cell: (t) => t.name },
      { title: 'First number', width: '25%', cell: (t) => `${t.code}-0001` },
    ]} />
)
