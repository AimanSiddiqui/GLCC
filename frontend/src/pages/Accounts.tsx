import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { api, type Account, type AccountType } from '../api'
import { useSession } from '../session'
import { Dialog, Field, Form, Icon, Select, useSubmit } from '../ui'
import { EditorButtons, ListFrame, PAGE_SIZE, type EditorProps } from './ListPage'

export const TYPES: Record<AccountType, string> = {
  asset: 'Asset', liability: 'Liability', equity: 'Equity', income: 'Income', expense: 'Expense',
}
type Node = Account & { depth: number; hasChildren: boolean }

const useAccounts = () =>
  useQuery({ queryKey: ['accounts'], queryFn: () => api<Account[]>('accounts/') })

/** Orders the chart so that every account follows its group. Siblings sort by code. */
export function toTree(accounts: Account[]): Node[] {
  const children = Map.groupBy(accounts, (a) => a.parent)
  const walk = (parent: number | null, depth: number): Node[] =>
    (children.get(parent) ?? [])
      .toSorted((a, b) => a.code.localeCompare(b.code))
      .flatMap((a) => [{ ...a, depth, hasChildren: children.has(a.id) }, ...walk(a.id, depth + 1)])
  return walk(null, 0)
}

/** The ids of an account's group, that group's group and so on. */
function groupsAbove(accounts: Account[], id: number | null): number[] {
  const parent = accounts.find((a) => a.id === id)
  return parent ? [parent.id, ...groupsAbove(accounts, parent.parent)] : []
}

function Editor({ item, onClose, onDone, reveal }: EditorProps<Account> & {
  reveal: (group: number | null) => void
}) {
  const { can } = useSession()
  const accounts = useAccounts().data ?? []
  const [form, setForm] = useState({
    code: item?.code ?? '', name: item?.name ?? '', parent: item?.parent ?? null,
    type: item?.type ?? 'asset', is_postable: item?.is_postable ?? true,
    is_active: item?.is_active ?? true,
  })
  const { busy, error, fields, run } = useSubmit()
  const edit = can('accounts', 'write')
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }))
  const groups = toTree(accounts).filter((a) =>
    !a.is_postable && !(item && [a.id, ...groupsAbove(accounts, a.parent)].includes(item.id)))
  const save = () => edit && run(async () => {
    await api(item ? `accounts/${item.id}/` : 'accounts/', item ? 'PATCH' : 'POST', form)
    reveal(form.parent)
    onDone(item ? 'Account saved' : 'Account added')
  })
  const remove = () => run(async () => {
    await api(`accounts/${item!.id}/`, 'DELETE')
    onDone('Account deleted', true)
  })
  return (
    <Dialog title={item ? 'Account' : 'New account'} onClose={onClose}>
      <Form onSubmit={save} submit="Save account">
        <div className="pair code-name">
          <Field label="Code" autoFocus maxLength={20} value={form.code} disabled={!edit}
            error={fields.code} onChange={(e) => set({ code: e.target.value })} />
          <Field label="Name" maxLength={120} value={form.name} disabled={!edit}
            error={fields.name} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <Select label="Group" value={form.parent ?? ''} disabled={!edit} error={fields.parent}
          onChange={(e) => {
            const group = groups.find((g) => g.id === Number(e.target.value))
            set({ parent: group?.id ?? null, ...(group && { type: group.type }) })
          }}>
          <option value="">None (top level)</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>{'\u2003'.repeat(g.depth)}{g.code} {g.name}</option>
          ))}
        </Select>
        <div className="pair">
          <Select label="Type" value={form.type} disabled={!edit || form.parent !== null}
            error={fields.type} onChange={(e) => set({ type: e.target.value as AccountType })}>
            {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select label="Used for" value={form.is_postable ? 'entries' : 'group'} disabled={!edit}
            error={fields.is_postable}
            onChange={(e) => set({ is_postable: e.target.value === 'entries' })}>
            <option value="entries">Taking entries</option>
            <option value="group">Grouping accounts</option>
          </Select>
        </div>
        <label className="check"><input type="checkbox" checked={form.is_active} disabled={!edit}
          onChange={(e) => set({ is_active: e.target.checked })} />Active</label>
        {(fields.is_active || error) && (
          <p className="error" role="alert">{fields.is_active ?? error}</p>
        )}
        <EditorButtons canSave={edit} canDelete={!!item && can('accounts', 'delete')} busy={busy}
          saveLabel="Save" onDelete={remove} onClose={onClose} />
      </Form>
    </Dialog>
  )
}

export function Accounts() {
  const query = useAccounts()
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set())
  const [q, setQ] = useState('')
  const [wanted, setPage] = useState(1)
  const accounts = query.data
  const tree = useMemo(() => accounts && toTree(accounts), [accounts])

  const text = q.trim().toLowerCase()
  const shown = useMemo(() => {
    if (!tree) return undefined
    if (text) return tree.filter((a) => `${a.code} ${a.name}`.toLowerCase().includes(text))
    const visible = new Set<number | null>([null])
    return tree.filter((a) => {
      if (!visible.has(a.parent)) return false
      if (expanded.has(a.id)) visible.add(a.id)
      return true
    })
  }, [tree, text, expanded])
  const page = Math.min(wanted, Math.max(1, Math.ceil((shown?.length ?? 0) / PAGE_SIZE)))

  const fold = (id: number, open: boolean) => setExpanded((now) => {
    const next = new Set(now)
    if (open) next.add(id)
    else next.delete(id)
    return next
  })
  const reveal = (group: number | null) =>
    setExpanded((now) => new Set([...now, ...groupsAbove(accounts ?? [], group)]))

  return (
    <ListFrame<Node> title="Accounts" noun="account" module="accounts" path="accounts"
      starter="Add a standard chart of accounts" name={(a) => a.name}
      renderEditor={(props) => <Editor {...props} reveal={reveal} />}
      rows={shown?.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)} count={shown?.length ?? 0}
      total={text ? undefined : accounts?.length}
      page={page} onPage={setPage} q={q} onSearch={(v) => { setQ(v); setPage(1) }}
      error={query.error}
      lead={(a) => {
        const open = expanded.has(a.id)
        return (
          <span style={{ paddingLeft: text ? 0 : Math.min(a.depth, 6) * 24 }} className="indent">
            {a.hasChildren && !text ? (
              <button type="button" className="fold" tabIndex={-1} aria-expanded={open}
                aria-label={`${open ? 'Collapse' : 'Expand'} ${a.name}`}
                onClick={(e) => { e.stopPropagation(); fold(a.id, !open) }}>
                <Icon name={open ? 'down' : 'right'} />
              </button>
            ) : <span className="fold" />}
          </span>
        )
      }}
      onRowKey={(key, a) => {
        if (text || !a.hasChildren || (key !== 'ArrowRight' && key !== 'ArrowLeft')) return false
        fold(a.id, key === 'ArrowRight')
        return true
      }}
      columns={[
        { title: 'Account', width: '56%', cell: (a) => (
          <span className={a.is_postable ? 'leaf' : ''}><span className="code">{a.code}</span>{a.name}</span>
        ) },
        { title: 'Type', width: '16%', cell: (a) => TYPES[a.type] },
        { title: 'Used for', width: '16%', cell: (a) => a.is_postable ? 'Entries' : 'Group' },
        { title: 'Status', width: '12%', cell: (a) => (
          <span className={a.is_active ? 'pill on' : 'pill'}>{a.is_active ? 'Active' : 'Off'}</span>
        ) },
      ]} />
  )
}
