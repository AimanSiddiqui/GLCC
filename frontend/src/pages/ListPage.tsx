import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode } from 'react'
import { api, type Page } from '../api'
import { useSession } from '../session'
import { Icon, useSubmit, useToast } from '../ui'

export const PAGE_SIZE = 8
export type EditorProps<T> = {
  item: T | null
  onClose: () => void
  /** Closes the form, refreshes the lists and shows the message. */
  onDone: (message: string, removed?: boolean) => void
}
type Column<T> = { title: string; width: string; end?: boolean; cell: (row: T) => ReactNode }
type Common<T> = {
  title: string
  /** Left out where records can't be added by hand. */
  noun?: string
  /** The module whose access decides what the user may do here. */
  module: string
  path: string
  columns: Column<T>[]
  name: (row: T) => string
  /** Offers to fill an empty list with the usual records. */
  starter?: string
}

/** The look and the keys of every list. Where the rows come from is up to the caller. */
export function ListFrame<T extends { id: number }>(props: Common<T> & {
  renderEditor: (props: EditorProps<T>) => ReactNode
  /** Takes over from the form, for records with a screen of their own. Null means new. */
  onOpen?: (row: T | null) => void
  tools?: ReactNode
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
  const { title, noun, module, path, columns, name, starter, rows, count, page, onPage, q } = props
  const { can } = useSession()
  const toast = useToast()
  const client = useQueryClient()
  const body = useRef<HTMLTableSectionElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [editing, setEditing] = useState<T | 'new' | null>(null)
  const open = (row: T | 'new') =>
    props.onOpen ? props.onOpen(row === 'new' ? null : row) : setEditing(row)
  const fill = useSubmit()
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE))
  const turn = (by: number) => onPage(Math.min(pages, Math.max(1, page + by)))
  const lower = title.toLowerCase()

  const done = async (message: string, removed = false) => {
    setEditing(null)
    toast(message)
    // Deleting the last row of the last page would leave an empty page behind.
    if (removed && page > 1 && rows?.length === 1) onPage(page - 1)
    await client.invalidateQueries()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (editing) return
    const buttons = [...(body.current?.querySelectorAll<HTMLElement>('.row') ?? [])]
    const at = buttons.indexOf(document.activeElement as HTMLElement)
    const row = rows?.[at]
    if (e.key === 'ArrowDown') buttons[Math.min(buttons.length - 1, at + 1)]?.focus()
    else if (e.key === 'ArrowUp') (at > 0 ? buttons[at - 1] : search.current)?.focus()
    else if (e.key === 'PageDown') turn(1)
    else if (e.key === 'PageUp') turn(-1)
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
              <button type="button" disabled={fill.busy} onClick={() => fill.run(async () => {
                await api(`${path}/starter/`, 'POST')
                await done('Added. Change or delete anything you don\'t need.')
                search.current?.focus()
              })}>{starter}</button>
            )}
            {fill.error && <p className="error" role="alert">{fill.error}</p>}
          </div>
        )}
        <footer>
          <span>{props.total ?? count} in total</span>
          <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => turn(-1)}>
            <Icon name="left" />
          </button>
          <span>Page {page} of {pages}</span>
          <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => turn(1)}>
            <Icon name="right" />
          </button>
        </footer>
      </section>
      {editing && props.renderEditor({
        item: editing === 'new' ? null : editing, onClose: () => setEditing(null), onDone: done,
      })}
    </div>
  )
}

/** A list that the server searches and pages. */
export function ListPage<T extends { id: number }>({ Editor, filter, ...props }: Common<T> & {
  Editor?: ComponentType<EditorProps<T>>
  onOpen?: (row: T | null) => void
  tools?: ReactNode
  filter?: { name: string; label: string; options: Record<string, string> }
}) {
  const { path } = props
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [chosen, setChosen] = useState('')
  const query = useQuery({
    queryKey: [path, q, page, chosen],
    queryFn: () => api<Page<T>>(
      `${path}/?${new URLSearchParams({ q, page: String(page), page_size: String(PAGE_SIZE),
        ...(filter && { [filter.name]: chosen }) })}`),
    placeholderData: keepPreviousData,
  })
  return (
    <ListFrame {...props} renderEditor={(p) => Editor && <Editor {...p} />}
      tools={<>{props.tools}{filter && (
        <select aria-label={filter.label} value={chosen}
          onChange={(e) => { setChosen(e.target.value); setPage(1) }}>
          {Object.entries(filter.options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      )}</>} rows={query.data?.results} count={query.data?.count ?? 0} page={page}
      onPage={setPage} q={q} onSearch={(text) => { setQ(text); setPage(1) }} error={query.error} />
  )
}

/** Save, cancel and a delete that asks once more before it acts. */
export function EditorButtons({ canSave, canDelete, busy, saveLabel, onDelete, onClose }: {
  canSave: boolean; canDelete: boolean; busy: boolean; saveLabel: string
  onDelete: () => void; onClose: () => void
}) {
  const [asking, setAsking] = useState(false)
  // The key stops React from turning Cancel and Save into Keep it and Delete in place.
  if (asking) return (
    <div key="asking" className="buttons">
      <span>Delete this for good?</span>
      <button type="button" autoFocus onClick={() => setAsking(false)}>Keep it</button>
      <button type="button" className="danger" disabled={busy} onClick={onDelete}>Delete</button>
    </div>
  )
  return (
    <div className="buttons">
      {canDelete && <button type="button" className="quiet" onClick={() => setAsking(true)}>Delete</button>}
      <button type="button" className="end" onClick={onClose}>{canSave ? 'Cancel' : 'Close'}</button>
      {canSave && <button type="submit" className="primary" disabled={busy}>{saveLabel}</button>}
    </div>
  )
}
