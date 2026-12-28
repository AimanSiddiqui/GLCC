import { useQuery } from '@tanstack/react-query'
import { useRef, type KeyboardEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { download } from '../../shared/api/http'
import { useSession } from '../../shared/session'
import { dialogIsOpen, Icon, moveFocus, PageButtons, useSubmit, useWindowKeys } from '../../shared/ui'
import { changeAddress, readParams, type Go, type Report } from './report'
import './reports.css'
import { DENSE_ROWS, ROWS } from './size'
import { balanceSheet } from './views/balanceSheet'
import { chart } from './views/chart'
import { generalLedger } from './views/generalLedger'
import { incomeStatement } from './views/incomeStatement'
import { trialBalance } from './views/trialBalance'

// The tabs, in this order. Each report only ever gets the data of its own query.
const REPORTS: Report<any>[] = [trialBalance, generalLedger, incomeStatement, balanceSheet, chart]

export function ReportsPage() {
  const [address, setAddress] = useSearchParams()
  const { can } = useSession()
  const navigate = useNavigate()
  const { busy, error: failed, run } = useSubmit({ refresh: false })
  const body = useRef<HTMLTableSectionElement>(null)

  const params = readParams(address)
  const go: Go = (change, push = false) =>
    setAddress((old) => changeAddress(old, change), { replace: !push })
  const report = REPORTS.find((r) => r.id === params.view) ?? trialBalance
  const { data, error } = useQuery(report.query(params))
  const { heads, rows: given, count = given?.length ?? 0, empty, footer } = report.sheet(data, {
    params, go,
    openVoucher: can('vouchers', 'read')
      ? (id) => navigate(`/vouchers/${id}`, { state: { back: `/reports?${address}` } }) : undefined,
  })

  const size = report.dense ? DENSE_ROWS : ROWS
  const pages = Math.max(1, Math.ceil(count / size))
  const page = Math.min(params.page, pages)
  // Some reports arrive page by page, the others whole.
  const rows = given && given.length > size ? given.slice((page - 1) * size, page * size) : given
  const turn = (to: number) => { if (to >= 1 && to <= pages) go({ page: to }) }

  // On the window: opening a row replaces the table, and the focused row with it.
  useWindowKeys((e) => {
    if (e.altKey || e.ctrlKey || dialogIsOpen()) return
    if (e.key === 'PageDown') turn(page + 1)
    else if (e.key === 'PageUp') turn(page - 1)
    // Date fields use the arrows themselves.
    else if ((e.target as HTMLElement).matches('input, select')) return
    else if (e.key === 'ArrowDown') moveFocus(body.current, '.row', 1)
    else if (e.key === 'ArrowUp') moveFocus(body.current, '.row', -1)
    else return
    e.preventDefault()
  })
  const onTabKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = REPORTS.at((REPORTS.indexOf(report) + step) % REPORTS.length)!
    go({ view: next.id })
    document.getElementById(`report-${next.id}`)?.focus()
  }

  return (
    <div className="page reports">
      <header>
        <h1>Reports</h1>
        <div role="tablist" aria-label="Report" onKeyDown={onTabKey}>
          {REPORTS.map((r) => (
            <button key={r.id} id={`report-${r.id}`} type="button" role="tab" aria-selected={r === report}
              tabIndex={r === report ? 0 : -1} autoFocus={r === report} onClick={() => go({ view: r.id })}>{r.title}</button>
          ))}
        </div>
        <button type="button" className="primary" disabled={busy || !!error || !data}
          onClick={() => run(() => download(`reports/${report.pdf(params)}`))}>
          <Icon name="download" />{busy ? 'Preparing…' : 'Download PDF'}
        </button>
      </header>
      {report.Filters && <div className="details"><report.Filters params={params} go={go} /></div>}
      <section className="sheet">
        <div className={report.dense ? 'table dense' : 'table'}><table>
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
          <span className="turn"><PageButtons page={page} pages={pages} onPage={turn} /></span>
          {!error && footer}
        </footer>
      </section>
    </div>
  )
}
