import { EditorDialog, useEditor, type EditorProps } from '../../shared/records'
import { useSession } from '../../shared/session'
import { Field } from '../../shared/ui'
import { periods, type Period } from './api'
import './periods.css'

export function PeriodEditor(props: EditorProps<Period>) {
  const { item, onDone } = props
  const { can } = useSession()
  const editor = useEditor({
    ...props, resource: periods, module: 'periods', noun: 'period',
    initial: { name: item?.name ?? '', start: item?.start ?? '', end: item?.end ?? '' },
  })
  const { form, set, fields, edit, busy, run } = editor
  const toggle = () => item && run(
    () => periods.act(item.id, item.is_closed ? 'reopen' : 'close'),
    () => onDone(`${item.name} ${item.is_closed ? 'reopened' : 'closed'}`),
  )
  return (
    <EditorDialog editor={editor} title={item ? 'Fiscal period' : 'New fiscal period'}>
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
    </EditorDialog>
  )
}
