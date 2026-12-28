import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useSession } from '../session'
import { Icon, moveFocus, PageButtons, useSubmit, useToast } from '../ui'
import type { EditorProps, ListProps } from './types'

export const PAGE_SIZE = 8

/** The look and the keys of every list. Where the rows come from is up to the caller. */
export function ListFrame<T extends { id: number }>(props: ListProps<T> & {
  renderEditor?: (props: EditorProps<T>) => ReactNode
  /** Offered while the list is empty. */
  starter?: { label: string; add: () => Promise<unknown> }
  rows: T[] | undefined
  /** Rows to page through. `total` is what the footer reports, if that differs. */
  count: number
  total?: number
  page: number
  onPage: (page: number) => void
  q: string
  onSearch: (q: string) => void
  error: Error | null
  /** Drawn before the first cell, such as the arrow of a group. */
  lead?: (row: T) => ReactNode
  onRowKey?: (key: string, row: T) => boolean
}) {
  const { title, noun, module, columns, name, starter, rows, count, page, onPage, q } = props
  const { can } = useSession()
  const toast = useToast()
  const body = useRef<HTMLTableSectionElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [editing, setEditing] = useState<T | 'new' | null>(null)
  const open = (row: T | 'new') =>
    props.onOpen ? props.onOpen(row === 'new' ? null : row) : setEditing(row)
  const fill = useSubmit()
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE))
  const turn = (to: number) => {
    const next = Math.min(pages, Math.max(1, to))
    if (next !== page) onPage(next)
  }
  const lower = title.toLowerCase()

  const done = (message: string, removed = false) => {
    setEditing(null)
    toast(message)
    // Deleting the last row of the last page would leave an empty page behind.
    if (removed && page > 1 && rows?.length === 1) onPage(page - 1)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (editing) return
    const buttons = [...(body.current?.querySelectorAll('.row') ?? [])]
    const row = rows?.[buttons.indexOf(document.activeElement!)]
    if (e.key === 'ArrowDown') moveFocus(body.current, '.row', 1)
    else if (e.key === 'ArrowUp') { if (!moveFocus(body.current, '.row', -1)) search.current?.focus() }
    else if (e.key === 'PageDown') turn(page + 1)
    else if (e.key === 'PageUp') turn(page - 1)
    else if (!row || !props.onRowKey?.(e.key, row)) return
    e.preventDefault()
  }

  return (
    <div className="page" onKeyDown={onKeyDown}>
      <header>
        <h1>{title}</h1>
        <input ref={search} type="search" aria-label={`Search ${lower}`} placeholder="Search"
          autoFocus value={q} onChange={(e) => props.onSearch(e.target.value)} />
        {props.tools}
        {noun && can(module, 'write') && (
          <button type="button" className="primary" onClick={() => open('new')}>
            <Icon name="plus" />New {noun}
          </button>
        )}
      </header>
      <section className="sheet">
        <div className="table"><table>
          <thead><tr>{columns.map((c) => (
            <th key={c.title} scope="col" className={c.end ? 'end' : undefined} style={{ width: c.width }}>{c.title}</th>
          ))}</tr></thead>
          <tbody ref={body}>{rows?.map((row) => (
            <tr key={row.id} onClick={() => open(row)}>
              {columns.map((c, i) => (
                <td key={c.title} className={c.end ? 'end' : undefined}>{i ? c.cell(row) : (
                  <div className="first">
                    {props.lead?.(row)}
                    <button type="button" className="row" aria-label={`Open ${name(row)}`}>
                      {c.cell(row)}
                    </button>
                  </div>
                )}</td>
              ))}
            </tr>
          ))}</tbody>
        </table></div>
        {!rows && !props.error && <p className="empty">Loading…</p>}
        {props.error && <p className="empty error" role="alert">{props.error.message}</p>}
        {rows && count === 0 && (
          <div className="empty">
            <p>{q ? 'Nothing matches your search.' : `No ${lower} yet.`}</p>
            {!q && starter && can(module, 'write') && (
              <button type="button" disabled={fill.busy} onClick={() => fill.run(starter.add, () => {
                toast('Added. Change or delete anything you don\'t need.')
                search.current?.focus()
              })}>{starter.label}</button>
            )}
            {fill.error && <p className="error" role="alert">{fill.error}</p>}
          </div>
        )}
        <footer>
          <span>{props.total ?? count} in total</span>
          <PageButtons page={page} pages={pages} onPage={turn} />
        </footer>
      </section>
      {editing && props.renderEditor?.({
        item: editing === 'new' ? null : editing, onClose: () => setEditing(null), onDone: done,
      })}
    </div>
  )
}
