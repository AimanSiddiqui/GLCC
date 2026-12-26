import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { api, type Page } from '../api'
import { useSession } from '../session'
import { Icon, useToast } from '../ui'

export const PAGE_SIZE = 8
export type EditorProps<T> = {
  item: T | null
  onClose: () => void
  /** Closes the form, refreshes the lists and shows the message. */
  onDone: (message: string) => void
}
type Column<T> = { title: string; width: string; cell: (row: T) => ReactNode }

export function ListPage<T extends { id: number }>({ title, noun, path, columns, name, Editor }: {
  title: string
  noun: string
  path: string
  columns: Column<T>[]
  name: (row: T) => string
  Editor: (props: EditorProps<T>) => ReactNode
}) {
  const { can } = useSession()
  const toast = useToast()
  const client = useQueryClient()
  const body = useRef<HTMLTableSectionElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<T | 'new' | null>(null)
  const query = useQuery({
    queryKey: [path, q, page],
    queryFn: () => api<Page<T>>(
      `${path}/?${new URLSearchParams({ q, page: String(page), page_size: String(PAGE_SIZE) })}`),
    placeholderData: keepPreviousData,
  })
  const count = query.data?.count ?? 0
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE))
  const turn = (by: number) => setPage((p) => Math.min(pages, Math.max(1, p + by)))

  const done = async (message: string) => {
    setEditing(null)
    toast(message)
    // Deleting the last row of the last page would leave an empty page behind.
    if (page > 1 && query.data?.results.length === 1) setPage(page - 1)
    await client.invalidateQueries()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (editing) return
    const rows = [...(body.current?.querySelectorAll<HTMLElement>('button') ?? [])]
    const at = rows.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'ArrowDown') rows[Math.min(rows.length - 1, at + 1)]?.focus()
    else if (e.key === 'ArrowUp') (at > 0 ? rows[at - 1] : search.current)?.focus()
    else if (e.key === 'PageDown') turn(1)
    else if (e.key === 'PageUp') turn(-1)
    else return
    e.preventDefault()
  }

  return (
    <div className="page" onKeyDown={onKeyDown}>
      <header>
        <h1>{title}</h1>
        <input ref={search} type="search" aria-label={`Search ${title.toLowerCase()}`}
          placeholder="Search" autoFocus value={q}
          onChange={(e) => { setQ(e.target.value); setPage(1) }} />
        {can('users', 'write') && (
          <button type="button" className="primary" onClick={() => setEditing('new')}>
            <Icon name="plus" />New {noun}
          </button>
        )}
      </header>
      <section className="sheet">
        <div className="table"><table>
          <thead><tr>{columns.map((c) => (
            <th key={c.title} scope="col" style={{ width: c.width }}>{c.title}</th>
          ))}</tr></thead>
          <tbody ref={body}>{query.data?.results.map((row) => (
            <tr key={row.id} onClick={() => setEditing(row)}>
              {columns.map((c, i) => (
                <td key={c.title}>{i ? c.cell(row) : (
                  <button type="button" className="row" aria-label={`Open ${name(row)}`}>
                    {c.cell(row)}
                  </button>
                )}</td>
              ))}
            </tr>
          ))}</tbody>
        </table></div>
        {query.isPending && <p className="empty">Loading…</p>}
        {query.isError && <p className="empty error" role="alert">{query.error.message}</p>}
        {query.data?.count === 0 && (
          <p className="empty">{q ? 'Nothing matches your search.' : `No ${title.toLowerCase()} yet.`}</p>
        )}
        <footer>
          <span>{count} in total</span>
          <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => turn(-1)}>
            <Icon name="left" />
          </button>
          <span>Page {page} of {pages}</span>
          <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => turn(1)}>
            <Icon name="right" />
          </button>
        </footer>
      </section>
      {editing && (
        <Editor item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={done} />
      )}
    </div>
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
