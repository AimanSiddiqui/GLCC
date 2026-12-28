import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { today } from '../../shared/lib/dates'
import { formatAmount } from '../../shared/lib/money'
import { useSession } from '../../shared/session'
import { dialogIsOpen, Icon, PageButtons, useSubmit, useToast, useWindowKeys } from '../../shared/ui'
import type { Account } from '../accounts'
import type { VoucherType } from '../voucher-types'
import { vouchers, type Voucher } from './api'
import { Confirm, Reverse } from './dialogs'
import { LINES, pagesOf, problemWith, toBody, totalsOf, type Header } from './draft'
import { LinesTable } from './LinesTable'
import { StatusPill } from './StatusPill'
import { useDraft } from './useDraft'
import './vouchers.css'

function history(v?: Voucher): string {
  if (!v) return ''
  if (v.reversed_by_number) return `Reversed by ${v.reversed_by_number}`
  if (v.reverses_number) return `Reverses ${v.reverses_number}`
  return v.posted_by ? `Posted by ${v.posted_by}` : `Started by ${v.created_by}`
}

export function VoucherForm({ voucher, types, accounts }: {
  voucher: Voucher | undefined; types: VoucherType[]; accounts: Account[]
}) {
  const { can } = useSession()
  const navigate = useNavigate()
  // The screen that opened this voucher says where to return to.
  const back: string = useLocation().state?.back ?? '/vouchers'
  const client = useQueryClient()
  const toast = useToast()
  const { busy, error, fields, run } = useSubmit()
  const { draft, dispatch, root, blocker, markSaved } = useDraft(voucher, {
    type: voucher?.type ?? types.find((t) => t.code === 'PV')?.id ?? types[0]?.id ?? 0,
    date: voucher?.date ?? today(), note: voucher?.note ?? '', reference: voucher?.reference ?? '',
  })
  const [version, setVersion] = useState(voucher?.version)
  const [problem, setProblem] = useState('')
  const [dialog, setDialog] = useState<'reverse' | 'delete' | null>(null)

  const { header, lines, page } = draft
  const { debit, credit, difference } = totalsOf(draft)
  const pages = pagesOf(draft)
  const status = voucher?.status ?? 'draft'
  const open = status === 'draft'
  const edit = open && can('vouchers', 'write')
  const mayPost = can('vouchers', 'post')
  const change = (part: Partial<Header>) => dispatch({ type: 'header', change: part })

  const save = (post: boolean) => {
    if (!open || (post ? !mayPost : !edit)) return
    const found = problemWith(draft, post)
    setProblem(found)
    if (found) return
    run(
      () => edit
        ? vouchers.save(voucher?.id, { ...toBody(draft), version, post })
        : vouchers.post(voucher!.id, version),
      (saved) => {
        markSaved()
        setVersion(saved.version)
        toast(post ? `${saved.number} posted` : 'Draft saved')
        if (!voucher) navigate(`/vouchers/${saved.id}`, { replace: true, state: { back } })
      },
    )
  }
  const remove = () => run(() => vouchers.remove(voucher!.id), () => {
    markSaved()
    toast('Draft deleted')
    navigate(back)
    client.removeQueries({ queryKey: vouchers.one(voucher!.id).queryKey })
  })

  useWindowKeys((e) => {
    if (busy || dialogIsOpen()) return
    const ctrl = e.ctrlKey || e.metaKey
    const target = e.target as HTMLElement
    const cell = target.closest<HTMLElement>('[data-cell]')?.dataset.cell?.split('-').map(Number)
    const [row, column] = cell ?? []
    if ((ctrl && e.key === 'Enter') || e.key === 'F9') save(true)
    else if (ctrl && e.key.toLowerCase() === 's') save(false)
    else if (e.key === 'F4') { if (edit) dispatch({ type: 'add' }) }
    else if (e.key === 'PageDown') dispatch({ type: 'page', page: page + 1 })
    else if (e.key === 'PageUp') dispatch({ type: 'page', page: page - 1 })
    else if (e.key === 'Escape') navigate(back)
    else if (row === undefined || column === undefined || target.tagName !== 'INPUT') return
    else if (e.key === 'F8') { if (edit) dispatch({ type: 'remove', row }) }
    else if (e.key === 'Enter') { if (edit) dispatch({ type: 'next', row, column }) }
    else if (e.key === 'ArrowDown') dispatch({ type: 'focus', row: row + 1, column })
    else if (e.key === 'ArrowUp') dispatch({ type: 'focus', row: row - 1, column })
    else return
    e.preventDefault()
  })

  const heading = types.find((t) => t.id === header.type)?.name ?? voucher?.type_name
  const message = problem || error || Object.values(fields)[0]
  const from = page * LINES
  return (
    <div className="page voucher" ref={root}>
      <header>
        <button type="button" className="back" aria-label="Back" onClick={() => navigate(back)}>
          <Icon name="left" />
        </button>
        <h1>{heading} voucher{voucher?.number && ` ${voucher.number}`}</h1>
        <StatusPill status={status} />
        <div className="actions">
          {voucher && open && can('vouchers', 'delete') && (
            <button type="button" className="quiet" onClick={() => setDialog('delete')}>Delete</button>
          )}
          {status === 'posted' && mayPost && !voucher!.reverses && !voucher!.is_closing && (
            <button type="button" onClick={() => setDialog('reverse')}>Reverse</button>
          )}
          {edit && <button type="button" disabled={busy} onClick={() => save(false)}>Save draft</button>}
          {open && mayPost && (
            <button type="button" className="primary" disabled={busy} onClick={() => save(true)}>Post voucher</button>
          )}
          {!open && can('vouchers', 'write') && (
            <button type="button" className="primary" autoFocus
              onClick={() => navigate('/vouchers/new', { state: { back } })}>
              <Icon name="plus" />New voucher
            </button>
          )}
        </div>
      </header>
      <div className="details">
        <label>Type<select value={header.type} disabled={!edit} onChange={(e) => change({ type: Number(e.target.value) })}>
          {!types.length && <option value={0}>None yet</option>}
          {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select></label>
        <label>Date<input type="date" value={header.date} readOnly={!edit} onChange={(e) => change({ date: e.target.value })} /></label>
        <label className="wide">Note<input maxLength={255} autoComplete="off" value={header.note} readOnly={!edit}
          onChange={(e) => change({ note: e.target.value })} /></label>
        <label>Reference<input maxLength={60} autoComplete="off" placeholder={edit ? 'Cheque or bill no.' : ''}
          value={header.reference} readOnly={!edit} onChange={(e) => change({ reference: e.target.value })} /></label>
      </div>
      <section className="sheet">
        <LinesTable draft={draft} accounts={accounts} edit={edit} dispatch={dispatch} />
        <div className="under">
          {edit && <button type="button" className="add" onClick={() => dispatch({ type: 'add' })}><Icon name="plus" />Add line</button>}
          {pages > 1 && <span className="pager">
            <PageButtons page={page + 1} pages={pages} what="lines" onPage={(to) => dispatch({ type: 'page', page: to - 1 })}>
              {`Lines ${from + 1}–${Math.min(lines.length, from + LINES)} of ${lines.length}`}
            </PageButtons>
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
        <Confirm title="Delete this draft?" safe="Keep it" danger="Delete" busy={busy}
          onSafe={() => setDialog(null)} onDanger={remove}>
          <p>It has no number yet, so nothing goes missing from your records.</p>
          {error && <p className="error" role="alert">{error}</p>}
        </Confirm>
      )}
      {blocker.state === 'blocked' && (
        <Confirm title="Leave without saving?" safe="Stay" danger="Leave"
          onSafe={() => blocker.reset()} onDanger={() => blocker.proceed()}>
          <p>Your changes to this voucher will be lost.</p>
        </Confirm>
      )}
    </div>
  )
}
