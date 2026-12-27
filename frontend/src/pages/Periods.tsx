import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, type Period } from '../api'
import { showDate } from '../dates'
import { useSession } from '../session'
import { Dialog, Field, Form, useSubmit, useToast } from '../ui'
import { EditorButtons, ListPage, type EditorProps } from './ListPage'
import { YearEnd } from './YearEnd'

function Editor({ item, onClose, onDone }: EditorProps<Period>) {
  const { can } = useSession()
  const [form, setForm] = useState({ name: item?.name ?? '', start: item?.start ?? '', end: item?.end ?? '' })
  const { busy, error, fields, run } = useSubmit()
  const edit = can('periods', 'write')
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }))
  const save = () => edit && run(async () => {
    await api(item ? `periods/${item.id}/` : 'periods/', item ? 'PATCH' : 'POST', form)
    onDone(item ? 'Period saved' : 'Period added')
  })
  const remove = () => run(async () => {
    await api(`periods/${item!.id}/`, 'DELETE')
    onDone('Period deleted', true)
  })
  const toggle = () => run(async () => {
    await api(`periods/${item!.id}/${item!.is_closed ? 'reopen' : 'close'}/`, 'POST')
    onDone(`${item!.name} ${item!.is_closed ? 'reopened' : 'closed'}`)
  })
  return (
    <Dialog title={item ? 'Fiscal period' : 'New fiscal period'} onClose={onClose}>
      <Form onSubmit={save} submit="Save period">
        <Field label="Name" autoFocus maxLength={60} value={form.name} disabled={!edit}
          error={fields.name} onChange={(e) => set({ name: e.target.value })} />
        <div className="pair">
          <Field label="Start" type="date" value={form.start} disabled={!edit || item?.is_closed}
            error={fields.start} onChange={(e) => set({ start: e.target.value })} />
          <Field label="End" type="date" value={form.end} disabled={!edit || item?.is_closed}
            error={fields.end} onChange={(e) => set({ end: e.target.value })} />
        </div>
        {item && can('periods', 'post') && (
          <div className="switch">
            <span>{item.is_closed ? 'Closed: nothing can be posted in it.' : 'Open: vouchers can be posted in it.'}</span>
            <button type="button" disabled={busy} onClick={toggle}>{item.is_closed ? 'Reopen' : 'Close period'}</button>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <EditorButtons canSave={edit} canDelete={!!item && can('periods', 'delete')} busy={busy}
          saveLabel="Save" onDelete={remove} onClose={onClose} />
      </Form>
    </Dialog>
  )
}

export function Periods() {
  const { can } = useSession()
  const toast = useToast()
  const client = useQueryClient()
  const [closing, setClosing] = useState(false)
  return <>
  <ListPage<Period> title="Fiscal periods" noun="period" module="periods" path="periods"
    tools={can('periods', 'post') && can('vouchers', 'post') && (
      <button type="button" onClick={() => setClosing(true)}>Close year</button>
    )}
    starter="Add the months of this year" name={(p) => p.name} Editor={Editor} columns={[
      { title: 'Name', width: '37%', cell: (p) => p.name },
      { title: 'Start', width: '22%', cell: (p) => showDate(p.start) },
      { title: 'End', width: '22%', cell: (p) => showDate(p.end) },
      { title: 'Status', width: '19%', cell: (p) => (
        <span className={p.is_closed ? 'pill' : 'pill on'}>{p.is_closed ? 'Closed' : 'Open'}</span>
      ) },
    ]} />
    {closing && <YearEnd onClose={() => setClosing(false)} onDone={(message) => {
      setClosing(false)
      toast(message)
      void client.invalidateQueries()
    }} />}
  </>
}
