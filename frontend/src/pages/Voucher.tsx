import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useBlocker, useLocation, useNavigate, useParams } from 'react-router'
import { api, type Account, type Page, type Voucher, type VoucherType } from '../api'
import { showDate, today } from '../dates'
import { formatAmount, parseAmount, showAmount, toServer } from '../money'
import { useSession } from '../session'
import { Dialog, Field, Form, Icon, useSubmit, useToast } from '../ui'
import { AccountPicker } from './AccountPicker'
import { EditorButtons } from './ListPage'

const LINES = 6
type Line = { key: number; account: number | null; description: string; debit: string; credit: string }

let lastKey = 0
const blank = (): Line => ({ key: ++lastKey, account: null, description: '', debit: '', credit: '' })
const isBlank = (l: Line) => !l.account && !l.description.trim() && !l.debit.trim() && !l.credit.trim()
const shown = (amount: string) => (Number(amount) ? showAmount(amount) : '')
const total = (lines: Line[], side: 'debit' | 'credit') =>
  lines.reduce((sum, l) => sum + (parseAmount(l[side]) ?? 0n), 0n)

export function VoucherPage() {
  const id = useParams().id!
  const query = useQuery({
    queryKey: ['voucher', id], queryFn: () => api<Voucher>(`vouchers/${id}/`),
    enabled: id !== 'new', refetchOnMount: 'always',
  })
  const types = useQuery({
    queryKey: ['voucher-types', 'all'],
    queryFn: () => api<Page<VoucherType>>('voucher-types/?page_size=200'),
  })
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: () => api<Account[]>('accounts/') })
  const error = query.error ?? types.error ?? accounts.error
  if (error) return <div className="page"><p className="error" role="alert">{error.message}</p></div>
  // Never start from a cached copy: saving it back would be refused as out of date.
  const ready = types.data && accounts.data && (id === 'new' || query.isFetchedAfterMount)
  if (!ready) return <div className="page"><p className="empty">Loading…</p></div>
  return (
    <VoucherForm key={`${id} ${query.data?.status}`} voucher={query.data}
      types={types.data.results} accounts={accounts.data} />
  )
}

function VoucherForm({ voucher, types, accounts }: {
  voucher: Voucher | undefined; types: VoucherType[]; accounts: Account[]
}) {
  const { can } = useSession()
  const navigate = useNavigate()
  // A report that opened this voucher says where to return to.
  const back: string = useLocation().state?.back ?? '/vouchers'
  const client = useQueryClient()
  const toast = useToast()
  const { busy, error, fields, run } = useSubmit()
  const [form, setForm] = useState({
    type: voucher?.type ?? types.find((t) => t.code === 'PV')?.id ?? types[0]?.id ?? 0,
    date: voucher?.date ?? today(), note: voucher?.note ?? '', reference: voucher?.reference ?? '',
  })
  const [lines, setLines] = useState<Line[]>(() => {
    const saved = voucher?.lines.map((l) => ({
      ...blank(), account: l.account, description: l.description,
      debit: shown(l.debit), credit: shown(l.credit),
    })) ?? []
    return saved.length ? saved : [blank(), blank()]
  })
  const [version, setVersion] = useState(voucher?.version)
  const [linePage, setLinePage] = useState(0)
  const [problem, setProblem] = useState('')
  const [dialog, setDialog] = useState<'reverse' | 'delete' | null>(null)
  const dirty = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const wanted = useRef<string | null>(null)

  const draft = !voucher || voucher.status === 'draft'
  const edit = draft && can('vouchers', 'write')
  const mayPost = can('vouchers', 'post')
  const debit = total(lines, 'debit')
  const credit = total(lines, 'credit')
  const difference = debit > credit ? debit - credit : credit - debit
  const pages = Math.ceil(lines.length / LINES)
  const from = linePage * LINES

  const blocker = useBlocker(() => dirty.current)
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  // Focus moves after React has drawn the cell, which may be on another page of lines.
  useEffect(() => {
    if (!wanted.current) return
    const cell = root.current?.querySelector<HTMLInputElement>(`[data-cell="${wanted.current}"] input`)
    wanted.current = null
    cell?.focus()
    cell?.select()
  })
  const focus = (row: number, column: number) => {
    wanted.current = `${row}-${column}`
    setLinePage(Math.floor(row / LINES))
    // Draws again even when the page stays the same.
    setLines((all) => [...all])
  }

  const change = (part: Partial<typeof form>) => { dirty.current = true; setForm((f) => ({ ...f, ...part })) }
  const changeLine = (row: number, part: Partial<Line>) => {
    dirty.current = true
    setLines((all) => all.map((l, i) => (i === row ? { ...l, ...part } : l)))
  }
  const addLine = () => {
    if (!edit) return
    setLines((all) => [...all, blank()])
    focus(lines.length, 0)
  }
  const removeLine = (row: number) => {
    if (!edit) return
    dirty.current = true
    const left = lines.filter((_, i) => i !== row)
    setLines(left.length ? left : [blank()])
    focus(Math.max(0, Math.min(row, left.length - 1)), 0)
  }
  const next = (row: number, column: number) => {
    if (column < 3) focus(row, column + 1)
    else if (row < lines.length - 1) focus(row + 1, 0)
    else addLine()
  }

  /** What would stop the voucher from being posted. The server checks all of this again. */
  const check = (posting: boolean): string => {
    const used = lines.map((l, i) => [l, i + 1] as const).filter(([l]) => !isBlank(l))
    for (const [l, n] of used)
      if (parseAmount(l.debit) === null || parseAmount(l.credit) === null)
        return `Line ${n} has an amount that isn't valid.`
    if (!form.date) return 'Choose a date.'
    if (!form.type) return 'Add a voucher type first.'
    if (!posting) return ''
    for (const [l, n] of used) {
      if (!l.account) return `Line ${n} has no account.`
      if (!parseAmount(l.debit) && !parseAmount(l.credit)) return `Line ${n} has no amount.`
    }
    if (used.length < 2) return 'A voucher needs at least two lines.'
    return difference ? 'Debits and credits must match before posting.' : ''
  }

  const save = (post: boolean) => {
    if (!draft || (post ? !mayPost : !edit)) return
    const found = check(post)
    setProblem(found)
    if (found) return
    void run(async () => {
      let saved: Voucher
      if (edit) {
        const body = {
          ...form, version, post,
          lines: lines.filter((l) => !isBlank(l)).map((l) => ({
            account: l.account, description: l.description,
            debit: toServer(parseAmount(l.debit)!), credit: toServer(parseAmount(l.credit)!),
          })),
        }
        saved = await api(voucher ? `vouchers/${voucher.id}/` : 'vouchers/', voucher ? 'PATCH' : 'POST', body)
      } else saved = await api(`vouchers/${voucher!.id}/post/`, 'POST', { version })
      dirty.current = false
      setVersion(saved.version)
      toast(post ? `${saved.number} posted` : 'Draft saved')
      if (!voucher) navigate(`/vouchers/${saved.id}`, { replace: true })
      await client.invalidateQueries()
    })
  }
  const remove = () => run(async () => {
    await api(`vouchers/${voucher!.id}/`, 'DELETE')
    dirty.current = false
    toast('Draft deleted')
    navigate('/vouchers')
    client.removeQueries({ queryKey: ['voucher', String(voucher!.id)] })
    await client.invalidateQueries({ queryKey: ['vouchers'] })
  })

  const onKeyDown = (e: KeyboardEvent) => {
    if (busy || document.querySelector('dialog[open]')) return
    const ctrl = e.ctrlKey || e.metaKey
    const target = e.target as HTMLElement
    const cell = target.closest<HTMLElement>('[data-cell]')?.dataset.cell?.split('-').map(Number)
    const [row, column] = cell ?? []
    if ((ctrl && e.key === 'Enter') || e.key === 'F9') save(true)
    else if (ctrl && e.key.toLowerCase() === 's') save(false)
    else if (e.key === 'F4') addLine()
    else if (e.key === 'PageDown') setLinePage(Math.min(pages - 1, linePage + 1))
    else if (e.key === 'PageUp') setLinePage(Math.max(0, linePage - 1))
    else if (e.key === 'Escape') navigate(back)
    else if (row === undefined || column === undefined || target.tagName !== 'INPUT') return
    else if (e.key === 'F8') removeLine(row)
    else if (e.key === 'Enter') { if (edit) next(row, column) }
    else if (e.key === 'ArrowDown') focus(Math.min(lines.length - 1, row + 1), column)
    else if (e.key === 'ArrowUp') focus(Math.max(0, row - 1), column)
    else return
    e.preventDefault()
  }

  // On the window, so the shortcuts work wherever the focus is.
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const amount = (line: Line, row: number, column: number, side: 'debit' | 'credit') => {
    const bad = parseAmount(line[side]) === null
    return (
      <td data-cell={`${row}-${column}`}>
        <input aria-label={side === 'debit' ? 'Debit' : 'Credit'} className="amount" inputMode="decimal"
          autoComplete="off" placeholder={edit ? '0.00' : ''} value={line[side]} readOnly={!edit} aria-invalid={bad}
          onChange={(e) => changeLine(row, {
            // A line is one or the other, so typing one side clears its opposite.
            [side]: e.target.value, ...(e.target.value && { [side === 'debit' ? 'credit' : 'debit']: '' }),
          })}
          onBlur={() => {
            const cents = parseAmount(line[side])
            if (edit && cents !== null && line[side]) {
              const tidy = cents ? formatAmount(cents) : ''
              setLines((all) => all.map((l) => (l.key === line.key ? { ...l, [side]: tidy } : l)))
            }
          }} />
      </td>
    )
  }

  const heading = types.find((t) => t.id === form.type)?.name ?? voucher?.type_name
  const status = voucher?.status ?? 'draft'
  const message = problem || error || Object.values(fields)[0]
  return (
    <div className="page voucher" ref={root}>
      <header>
        <button type="button" className="back" aria-label="Back" onClick={() => navigate(back)}>
          <Icon name="left" />
        </button>
        <h1>{heading} voucher{voucher?.number && ` ${voucher.number}`}</h1>
        <span className={status === 'posted' ? 'pill on' : 'pill'}>{STATUS[status]}</span>
        <div className="actions">
          {voucher && draft && can('vouchers', 'delete') && (
            <button type="button" className="quiet" onClick={() => setDialog('delete')}>Delete</button>
          )}
          {status === 'posted' && mayPost && !voucher!.reverses && !voucher!.is_closing && (
            <button type="button" onClick={() => setDialog('reverse')}>Reverse</button>
          )}
          {edit && <button type="button" disabled={busy} onClick={() => save(false)}>Save draft</button>}
          {draft && mayPost && (
            <button type="button" className="primary" disabled={busy} onClick={() => save(true)}>Post voucher</button>
          )}
          {!draft && can('vouchers', 'write') && (
            <button type="button" className="primary" autoFocus onClick={() => navigate('/vouchers/new')}>
              <Icon name="plus" />New voucher
            </button>
          )}
        </div>
      </header>
      <div className="details">
        <label>Type<select value={form.type} disabled={!edit} onChange={(e) => change({ type: Number(e.target.value) })}>
          {!types.length && <option value={0}>None yet</option>}
          {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select></label>
        <label>Date<input type="date" value={form.date} readOnly={!edit} onChange={(e) => change({ date: e.target.value })} /></label>
        <label className="wide">Note<input maxLength={255} autoComplete="off" value={form.note} readOnly={!edit}
          onChange={(e) => change({ note: e.target.value })} /></label>
        <label>Reference<input maxLength={60} autoComplete="off" placeholder={edit ? 'Cheque or bill no.' : ''}
          value={form.reference} readOnly={!edit} onChange={(e) => change({ reference: e.target.value })} /></label>
      </div>
      <section className="sheet">
        <div className="lines"><table>
          <thead><tr>
            <th scope="col" style={{ width: '30%' }}>Account</th><th scope="col" style={{ width: '31%' }}>Description</th>
            <th scope="col" style={{ width: '17%' }}>Debit</th><th scope="col" style={{ width: '17%' }}>Credit</th>
            <th style={{ width: 52 }} />
          </tr></thead>
          <tbody>{lines.slice(from, from + LINES).map((line, i) => {
            const row = from + i
            return (
              <tr key={line.key}>
                <td data-cell={`${row}-0`}>
                  <AccountPicker accounts={accounts} value={line.account} disabled={!edit} up={i > 2}
                    ref={(el) => { if (el && row === 0 && !voucher && !lines.some((l) => !isBlank(l)) && !root.current?.contains(document.activeElement)) el.focus() }}
                    onPick={(account) => changeLine(row, { account })} onNext={() => focus(row, 1)} />
                </td>
                <td data-cell={`${row}-1`}><input aria-label="Description" maxLength={255} autoComplete="off"
                  placeholder={edit ? 'Description' : ''} value={line.description} readOnly={!edit}
                  onChange={(e) => changeLine(row, { description: e.target.value })} /></td>
                {amount(line, row, 2, 'debit')}
                {amount(line, row, 3, 'credit')}
                <td>{edit && (
                  <button type="button" className="remove" aria-label={`Remove line ${row + 1}`} onClick={() => removeLine(row)}>
                    <Icon name="close" />
                  </button>
                )}</td>
              </tr>
            )
          })}</tbody>
        </table></div>
        <div className="under">
          {edit && <button type="button" className="add" onClick={addLine}><Icon name="plus" />Add line</button>}
          {pages > 1 && <span className="pager">
            <button type="button" aria-label="Previous lines" disabled={!linePage} onClick={() => setLinePage(linePage - 1)}><Icon name="left" /></button>
            Lines {from + 1}–{Math.min(lines.length, from + LINES)} of {lines.length}
            <button type="button" aria-label="Next lines" disabled={linePage >= pages - 1} onClick={() => setLinePage(linePage + 1)}><Icon name="right" /></button>
          </span>}
        </div>
        <footer>
          {message ? <span className="error" role="alert">{message}</span> : <span>{history(voucher)}</span>}
          <span className={difference ? 'pill out' : 'pill on'}>
            {difference ? `Out by ${formatAmount(difference)}` : 'Balanced'}
          </span>
          <span>Debit <b>{formatAmount(debit)}</b></span>
          <span>Credit <b>{formatAmount(credit)}</b></span>
        </footer>
      </section>
      {dialog === 'reverse' && <Reverse voucher={voucher!} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <Dialog title="Delete this draft?" onClose={() => setDialog(null)}>
          <p>It has no number yet, so nothing goes missing from your records.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="buttons">
            <button type="button" className="end" onClick={() => setDialog(null)}>Keep it</button>
            <button type="button" className="danger" disabled={busy} onClick={remove}>Delete</button>
          </div>
        </Dialog>
      )}
      {blocker.state === 'blocked' && (
        <Dialog title="Leave without saving?" onClose={() => blocker.reset()}>
          <p>Your changes to this voucher will be lost.</p>
          <div className="buttons">
            <button type="button" className="end" onClick={() => blocker.reset()}>Stay</button>
            <button type="button" className="danger" onClick={() => blocker.proceed()}>Leave</button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

export const STATUS = { draft: 'Draft', posted: 'Posted', reversed: 'Reversed' }

function history(v?: Voucher): string {
  if (!v) return ''
  if (v.reversed_by_number) return `Reversed by ${v.reversed_by_number}`
  if (v.reverses_number) return `Reverses ${v.reverses_number}`
  return v.posted_by ? `Posted by ${v.posted_by}` : `Started by ${v.created_by}`
}

function Reverse({ voucher, onClose }: { voucher: Voucher; onClose: () => void }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const toast = useToast()
  const [date, setDate] = useState(voucher.date > today() ? voucher.date : today())
  const { busy, error, fields, run } = useSubmit()
  const reverse = () => run(async () => {
    const made = await api<Voucher>(`vouchers/${voucher.id}/reverse/`, 'POST', { date: date || null })
    toast(`${voucher.number} reversed by ${made.number}`)
    onClose()
    navigate(`/vouchers/${made.id}`)
    await client.invalidateQueries()
  })
  return (
    <Dialog title={`Reverse ${voucher.number}`} onClose={onClose}>
      <Form onSubmit={reverse} submit="Reverse voucher">
        <p>This posts a new voucher with debits and credits swapped. {voucher.number}, dated {showDate(voucher.date)}, stays in the books.</p>
        <Field label="Date of the reversal" type="date" autoFocus value={date} error={fields.date}
          onChange={(e) => setDate(e.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <EditorButtons canSave canDelete={false} busy={busy} saveLabel="Reverse" onDelete={() => {}} onClose={onClose} />
      </Form>
    </Dialog>
  )
}
