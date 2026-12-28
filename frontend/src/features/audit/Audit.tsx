import { resource } from '../../shared/api/resource'
import { showTime } from '../../shared/lib/dates'
import { ListPage, type EditorProps } from '../../shared/records'
import { Dialog } from '../../shared/ui'
import './audit.css'

type Data = Record<string, unknown>
type AuditEntry = {
  id: number
  created_at: string
  user: string
  action: string
  record_type: string
  record_label: string
  before: Data | null
  after: Data | null
}
const audit = resource<AuditEntry>('audit')

const words = (key: string) => key.replaceAll('_', ' ').replace(/^is /, '')

function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '–'
  if (value === true) return 'Yes'
  if (value === false) return 'No'
  if (Array.isArray(value)) return value.map((v) => (
    v && typeof v === 'object' && 'debit' in v ? line(v as Data) : show(v)
  )).join(', ') || '–'
  if (typeof value === 'object')
    return Object.entries(value).map(([k, v]) => `${words(k)}: ${show(v)}`).join('; ') || '–'
  return String(value)
}
const line = (l: Data) =>
  `${l.account_code ?? 'no account'} ${Number(l.debit) ? `debit ${l.debit}` : `credit ${l.credit}`}`

/** The fields that differ. Ids are left out where the name beside them says it better. */
export function changes(before: Data | null, after: Data | null): [string, string, string][] {
  const all = { ...before, ...after }
  return Object.keys(all)
    .filter((k) => !(`${k}_name` in all || `${k}_number` in all) && k !== 'version')
    .map((k): [string, string, string] => [words(k), show(before?.[k]), show(after?.[k])])
    .filter(([, a, b]) => a !== b)
}

function Detail({ item, onClose }: EditorProps<AuditEntry>) {
  const e = item!
  const rows = changes(e.before, e.after)
  return (
    <Dialog title={`${e.record_label} ${e.action}`} onClose={onClose}>
      <p className="hint">{e.user}, {showTime(e.created_at)}</p>
      {rows.length > 0 && <table className="changes">
        <thead><tr><th scope="col">Field</th>{e.before && <th scope="col">Before</th>}{e.after && <th scope="col">After</th>}</tr></thead>
        <tbody>{rows.map(([field, a, b]) => (
          <tr key={field}><th scope="row">{field}</th>{e.before && <td>{a}</td>}{e.after && <td>{b}</td>}</tr>
        ))}</tbody>
      </table>}
      <div className="buttons"><button type="button" className="end" autoFocus onClick={onClose}>Close</button></div>
    </Dialog>
  )
}

export const Audit = () => (
  <ListPage<AuditEntry> title="Audit log" module="audit" resource={audit} Editor={Detail}
    name={(e) => `${e.record_label} ${e.action}`} columns={[
      { title: 'When', width: '20%', cell: (e) => showTime(e.created_at) },
      { title: 'Who', width: '25%', cell: (e) => e.user },
      { title: 'Action', width: '18%', cell: (e) => e.action },
      { title: 'Record', width: '37%', cell: (e) => `${e.record_label} (${e.record_type})` },
    ]} />
)
