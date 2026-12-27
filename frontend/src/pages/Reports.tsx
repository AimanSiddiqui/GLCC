import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import {
  api, download, type Account, type BalanceSheet, type IncomeStatement, type LedgerReport,
  type Section, type TrialBalance,
} from '../api'
import { showDate, today } from '../dates'
import { showAmount, showSigned } from '../money'
import { useSession } from '../session'
import { Icon, useSubmit } from '../ui'
import { AccountPicker } from './AccountPicker'
import { TYPES } from './Accounts'

const VIEWS = {
  trial: 'Trial balance', ledger: 'Ledger', income: 'Income statement', balance: 'Balance sheet', chart: 'Accounts',
}
const TITLES = { asset: 'Assets', liability: 'Liabilities', equity: 'Equity', income: 'Income', expense: 'Expenses' }
type View = keyof typeof VIEWS
const ROWS = 7
const DENSE_ROWS = 10 // statements read better with more of them in view

const amount = (text: string) => (Number(text) ? showAmount(text) : '')
/** Balances are debit minus credit, so a minus sign means a credit balance. */
export const balance = (text: string) =>
  Number(text) ? `${showAmount(text.replace('-', ''))} ${text.startsWith('-') ? 'Cr' : 'Dr'}` : '0.00'

type Row = { key: number | string; label: string; cells: ReactNode[]; open?: () => void; strong?: boolean }
type Sheet = {
  heads: { title: string; width: string; end?: boolean }[]
  rows: Row[] | undefined
  count: number
  empty: string
  footer?: ReactNode
}

export function Reports() {
  const [params, setParams] = useSearchParams()
  const { can } = useSession()
  const navigate = useNavigate()
  const { busy, error: failed, run } = useSubmit()
  const body = useRef<HTMLTableSectionElement>(null)
  const [pickerText, setPickerText] = useState(0)

  // Everything shown is in the address, so Back from a voucher returns to the same report.
  const view = (params.get('view') ?? 'trial') as View
  const now = today()
  const asOf = params.get('as_of') ?? now
  const start = params.get('start') ?? `${now.slice(0, 4)}-01-01`
  const end = params.get('end') ?? now
  const account = Number(params.get('account')) || null
  const wanted = Math.max(1, Number(params.get('page')) || 1)
  const set = (change: Record<string, string | number>, push = false) => setParams((old) => {
    const next = new URLSearchParams(old)
    if (!('page' in change)) next.delete('page')
    for (const [k, v] of Object.entries(change)) next.set(k, String(v))
    return next
  }, { replace: !push })

  const chart = useQuery({
    queryKey: ['reports', 'chart'], queryFn: () => api<(Account & { depth: number })[]>('reports/chart/'),
    enabled: view === 'ledger' || view === 'chart',
  })
  const trialPath = `as_of=${asOf}`
  const trial = useQuery({
    queryKey: ['reports', trialPath], queryFn: () => api<TrialBalance>(`reports/trial-balance/?${trialPath}`),
    enabled: view === 'trial' && !!asOf, placeholderData: keepPreviousData,
  })
  const ledgerPath = `account=${account}&start=${start}&end=${end}`
  const ledger = useQuery({
    queryKey: ['reports', ledgerPath, wanted],
    queryFn: () => api<LedgerReport>(`reports/general-ledger/?${ledgerPath}&page=${wanted}&page_size=${ROWS}`),
    enabled: view === 'ledger' && !!account && !!start && !!end,
    // Keeps the page while turning it, but never shows one account's figures under another.
    placeholderData: (old, query) => (query?.queryKey[1] === ledgerPath ? old : undefined),
  })

  const income = useQuery({
    queryKey: ['reports', 'income', start, end],
    queryFn: () => api<IncomeStatement>(`reports/income-statement/?start=${start}&end=${end}`),
    enabled: view === 'income' && !!start && !!end, placeholderData: keepPreviousData,
  })
  const position = useQuery({
    queryKey: ['reports', 'balance', asOf],
    queryFn: () => api<BalanceSheet>(`reports/balance-sheet/?${trialPath}`),
    enabled: view === 'balance' && !!asOf, placeholderData: keepPreviousData,
  })

  const dense = view === 'income' || view === 'balance'
  const size = dense ? DENSE_ROWS : ROWS
  const cut = <T,>(all: T[] | undefined) => {
    const page = Math.min(wanted, Math.max(1, Math.ceil((all?.length ?? 0) / size)))
    return all?.slice((page - 1) * size, page * size)
  }
  const statement = (sections: Section[] | undefined, from: string, to: string): Sheet => {
    const used = sections?.filter((s) => s.rows.length)
    const rows = used?.flatMap((s): Row[] => [
      { key: s.type, label: '', strong: true, cells: [TITLES[s.type as keyof typeof TITLES], '', showSigned(s.total)] },
      ...s.rows.map((r) => ({
        key: r.id ?? 'unclosed', label: `Open the ledger of ${r.name}`,
        cells: [<span style={{ paddingLeft: r.depth * 20 }}>{r.name}</span>, r.code, showSigned(r.amount)],
        open: r.id && !r.is_group
          ? () => set({ view: 'ledger', account: r.id!, start: from, end: to }, true) : undefined,
      })),
    ])
    return {
      heads: [{ title: 'Account', width: '60%' }, { title: 'Code', width: '15%' }, { title: 'Amount', width: '25%', end: true }],
      rows: cut(rows), count: rows?.length ?? 0, empty: 'Nothing was posted for these dates.',
    }
  }
  const sheets: Record<View, () => Sheet> = {
    trial: () => ({
      heads: [
        { title: 'Code', width: '12%' }, { title: 'Account', width: '36%' }, { title: 'Type', width: '14%' },
        { title: 'Debit', width: '19%', end: true }, { title: 'Credit', width: '19%', end: true },
      ],
      rows: cut(trial.data?.rows)?.map((r) => ({
        key: r.account, label: `Open the ledger of ${r.name}`,
        cells: [r.code, r.name, TYPES[r.type], amount(r.debit), amount(r.credit)],
        open: () => set({ view: 'ledger', account: r.account, start: `${asOf.slice(0, 4)}-01-01`, end: asOf }, true),
      })),
      count: trial.data?.rows.length ?? 0,
      empty: 'Nothing was posted up to this date.',
      footer: trial.data && <>
        <span>Debit <b>{showAmount(trial.data.debit)}</b></span>
        <span>Credit <b>{showAmount(trial.data.credit)}</b></span>
      </>,
    }),
    ledger: () => ({
      heads: [
        { title: 'Date', width: '13%' }, { title: 'Voucher', width: '12%' }, { title: 'Description', width: '27%' },
        { title: 'Debit', width: '15%', end: true }, { title: 'Credit', width: '15%', end: true },
        { title: 'Balance', width: '18%', end: true },
      ],
      rows: account ? ledger.data?.rows.map((r) => ({
        key: r.id, label: `Open ${r.number}`,
        cells: [showDate(r.date), r.number, r.description, amount(r.debit), amount(r.credit), balance(r.balance)],
        open: can('vouchers', 'read')
          ? () => navigate(`/vouchers/${r.voucher}`, { state: { back: `/reports?${params}` } }) : undefined,
      })) : [],
      count: ledger.data?.count ?? 0,
      empty: account ? 'Nothing was posted between these dates.' : 'Choose an account to see its entries.',
      footer: ledger.data && <>
        <span>Opening <b>{balance(ledger.data.opening)}</b></span>
        <span>Closing <b>{balance(ledger.data.closing)}</b></span>
      </>,
    }),
    income: () => ({
      ...statement(income.data?.sections, start, end),
      footer: income.data && (
        <span>{income.data.profit.startsWith('-') ? 'Net loss' : 'Net profit'} <b>{showSigned(income.data.profit.replace('-', ''))}</b></span>
      ),
    }),
    balance: () => ({
      ...statement(position.data?.sections, `${asOf.slice(0, 4)}-01-01`, asOf),
      footer: position.data && <>
        <span>Assets <b>{showSigned(position.data.assets)}</b></span>
        <span>Liabilities and equity <b>{showSigned(position.data.funding)}</b></span>
      </>,
    }),
    chart: () => ({
      heads: [
        { title: 'Code', width: '24%' }, { title: 'Account', width: '36%' }, { title: 'Type', width: '14%' },
        { title: 'Used for', width: '14%' }, { title: 'Status', width: '12%' },
      ],
      rows: cut(chart.data)?.map((a) => ({
        key: a.id, label: a.name,
        cells: [
          <span style={{ paddingLeft: a.depth * 20 }}>{a.code}</span>, a.name, TYPES[a.type],
          a.is_postable ? 'Entries' : 'Group', a.is_active ? 'Active' : 'Off',
        ],
      })),
      count: chart.data?.length ?? 0,
      empty: 'No accounts yet.',
    }),
  }
  const { heads, rows, count, empty, footer } = (sheets[view] ?? sheets.trial)()
  const pages = Math.max(1, Math.ceil(count / size))
  const page = Math.min(wanted, pages)
  const turn = (to: number) => to >= 1 && to <= pages && set({ page: to })
  const error = { trial, ledger, income, balance: position, chart }[view]?.error ?? (view === 'ledger' ? chart.error : null)

  const pdf = () => run(() => download({
    trial: `reports/trial-balance/pdf/?${trialPath}`,
    ledger: `reports/general-ledger/pdf/?${ledgerPath}`,
    income: `reports/income-statement/pdf/?start=${start}&end=${end}`,
    balance: `reports/balance-sheet/pdf/?${trialPath}`,
    chart: 'reports/chart/pdf/',
  }[view]))

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || document.querySelector('dialog[open]')) return
    const buttons = [...(body.current?.querySelectorAll<HTMLElement>('.row') ?? [])]
    const at = buttons.indexOf(document.activeElement as HTMLElement)
    const inField = (e.target as HTMLElement).matches('input, select')
    if (e.key === 'PageDown') turn(page + 1)
    else if (e.key === 'PageUp') turn(page - 1)
    // Date fields use the arrows themselves.
    else if (inField) return
    else if (e.key === 'ArrowDown') buttons[Math.min(buttons.length - 1, at + 1)]?.focus()
    else if (e.key === 'ArrowUp') buttons[Math.max(0, at - 1)]?.focus()
    else return
    e.preventDefault()
  }
  // On the window: opening a row replaces the table, and the focused row with it.
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })
  const onTabKey = (e: ReactKeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const names = Object.keys(VIEWS) as View[]
    const next = names[(names.indexOf(view) + step + names.length) % names.length]!
    set({ view: next })
    document.getElementById(`report-${next}`)?.focus()
  }

  return (
    <div className="page reports">
      <header>
        <h1>Reports</h1>
        <div role="tablist" aria-label="Report" onKeyDown={onTabKey}>
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <button key={v} id={`report-${v}`} type="button" role="tab" aria-selected={v === view}
              tabIndex={v === view ? 0 : -1} autoFocus={v === view} onClick={() => set({ view: v })}>{VIEWS[v]}</button>
          ))}
        </div>
        <button type="button" className="primary" onClick={pdf}
          disabled={busy || !!error || (view === 'ledger' && !ledger.data)}>
          <Icon name="download" />{busy ? 'Preparing…' : 'Download PDF'}
        </button>
      </header>
      {view !== 'chart' && <div className="details">
        {(view === 'trial' || view === 'balance') && (
          <label>As of<input type="date" value={asOf} onChange={(e) => set({ as_of: e.target.value })} /></label>
        )}
        {view === 'ledger' && (
          <div className="labelled"><span>Account</span>
            <AccountPicker key={pickerText} accounts={chart.data ?? []} value={account} disabled={!chart.data}
              up={false} inactive ref={null} onPick={(id) => id && set({ account: id })}
              onNext={() => setPickerText((n) => n + 1)} />
          </div>
        )}
        {(view === 'ledger' || view === 'income') && <>
          <label>From<input type="date" value={start} onChange={(e) => set({ start: e.target.value })} /></label>
          <label>To<input type="date" value={end} onChange={(e) => set({ end: e.target.value })} /></label>
        </>}
      </div>}
      <section className="sheet">
        <div className={dense ? 'table dense' : 'table'}><table>
          <thead><tr>{heads.map((h) => (
            <th key={h.title} scope="col" className={h.end ? 'end' : undefined} style={{ width: h.width }}>{h.title}</th>
          ))}</tr></thead>
          <tbody ref={body}>{!error && rows?.map((r) => (
            <tr key={r.key} onClick={r.open} className={`${r.open ? '' : 'still'} ${r.strong ? 'strong' : ''}`}>{r.cells.map((cell, i) => (
              <td key={i} className={heads[i]!.end ? 'end' : undefined}>
                {i || !r.open ? cell : <button type="button" className="row" aria-label={r.label}>{cell}</button>}
              </td>
            ))}</tr>
          ))}</tbody>
        </table></div>
        {(error || failed) && <p className="empty error" role="alert">{error?.message || failed}</p>}
        {!error && !rows && <p className="empty">Loading…</p>}
        {!error && rows && !count && <p className="empty">{empty}</p>}
        <footer>
          <span className="turn">
            <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => turn(page - 1)}><Icon name="left" /></button>
            Page {page} of {pages}
            <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => turn(page + 1)}><Icon name="right" /></button>
          </span>
          {!error && footer}
        </footer>
      </section>
    </div>
  )
}
