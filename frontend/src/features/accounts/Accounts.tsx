import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { ListFrame, PAGE_SIZE, useListState } from '../../shared/records'
import { Icon, Pill } from '../../shared/ui'
import { AccountEditor } from './AccountEditor'
import './accounts.css'
import { ACCOUNT_TYPES, accounts } from './api'
import { groupsAbove, toTree, type Node } from './tree'

export function Accounts() {
  const query = useQuery(accounts.all())
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set())
  const { q, page: wanted, change } = useListState()
  const chart = query.data
  const tree = useMemo(() => chart && toTree(chart), [chart])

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
    setExpanded((now) => new Set([...now, ...groupsAbove(chart ?? [], group)]))

  return (
    <ListFrame<Node> title="Accounts" noun="account" module="accounts"
      starter={{ label: 'Add a standard chart of accounts', add: accounts.addStarter }} name={(a) => a.name}
      renderEditor={(props) => <AccountEditor {...props} reveal={reveal} />}
      rows={shown?.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)} count={shown?.length ?? 0}
      total={text ? undefined : chart?.length}
      page={page} onPage={(to) => change({ page: to })} q={q} onSearch={(text) => change({ q: text })}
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
        { title: 'Type', width: '16%', cell: (a) => ACCOUNT_TYPES[a.type] },
        { title: 'Used for', width: '16%', cell: (a) => a.is_postable ? 'Entries' : 'Group' },
        { title: 'Status', width: '12%', cell: (a) => (
          <Pill on={a.is_active}>{a.is_active ? 'Active' : 'Off'}</Pill>
        ) },
      ]} />
  )
}
