import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useRef, type KeyboardEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, type OverviewReport, type Page, type Voucher } from '../api'
import { showTick, ticks } from '../chart'
import { showDate, today } from '../dates'
import { showAmount, showSigned } from '../money'
import { useSession } from '../session'
import { STATUS } from './Voucher'

const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return `${month.slice(0, 8)}${new Date(y, m, 0).getDate()}`
}
const monthName = (month: string, style: 'short' | 'long') =>
  new Date(month + 'T00:00:00').toLocaleDateString('en-GB', style === 'long' ? { month: 'long', year: 'numeric' } : { month: 'short' })

/** Income and expenses side by side. Each month opens its income statement. */
function Months({ rows, end }: { rows: OverviewReport['months']; end: string }) {
  const box = useRef<HTMLDivElement>(null)
  const values = rows.flatMap((r) => [Number(r.income), Number(r.expense)])
  const marks = ticks(Math.min(...values), Math.max(...values))
  const low = marks[0]!, span = marks.at(-1)! - low || 1
  const at = (n: number) => ((n - low) / span) * 100
  const bar = (kind: string, n: number) => (
    <i className={`bar ${kind} ${n < 0 ? 'below' : ''}`}
      style={{ bottom: `${at(Math.min(0, n))}%`, height: `${(Math.abs(n) / span) * 100}%` }} />
  )
  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    const links = [...box.current!.querySelectorAll('a')]
    links[links.indexOf(document.activeElement as HTMLAnchorElement) + step]?.focus()
    e.preventDefault()
  }
  return (
    <div className="plot">
      {marks.map((n) => <span key={n} className="tick" style={{ bottom: `${at(n)}%` }}><b>{showTick(n)}</b></span>)}
      <div className="months" ref={box} onKeyDown={onKeyDown}>
        {rows.map((r, i) => {
          const profit = Number(r.income) - Number(r.expense)
          return (
            <Link key={r.month} tabIndex={i === rows.length - 1 ? 0 : -1}
              className={i < 2 ? 'first' : i > 9 ? 'last' : undefined}
              to={`/reports?view=income&start=${r.month}&end=${monthEnd(r.month) < end ? monthEnd(r.month) : end}`}
              aria-label={`${monthName(r.month, 'long')}: income ${showSigned(r.income)}, expenses ${showSigned(r.expense)}`}>
              {bar('income', Number(r.income))}{bar('expense', Number(r.expense))}
              <span className="name">{monthName(r.month, 'short')}</span>
              <span className="tip" aria-hidden="true">
                <span>{monthName(r.month, 'long')}</span>
                <span><i className="key income" /><b>{showSigned(r.income)}</b> Income</span>
                <span><i className="key expense" /><b>{showSigned(r.expense)}</b> Expenses</span>
                <span><i className="key" /><b>{showSigned(profit.toFixed(2))}</b> {profit < 0 ? 'Loss' : 'Profit'}</span>
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

function Latest() {
  const navigate = useNavigate()
  const query = useQuery({
    queryKey: ['vouchers', 'latest'], queryFn: () => api<Page<Voucher>>('vouchers/?page_size=4'),
  })
  const open = (v: Voucher) => navigate(`/vouchers/${v.id}`, { state: { back: '/overview' } })
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('.row')]
    rows[rows.indexOf(document.activeElement as HTMLElement) + step]?.focus()
    e.preventDefault()
  }
  return (
    <section className="sheet latest" aria-label="Latest vouchers">
      <h2>Latest vouchers</h2>
      {query.error && <p className="error" role="alert">{query.error.message}</p>}
      {query.data?.count === 0 && <p className="hint">No vouchers yet.</p>}
      <div className="table dense"><table><tbody onKeyDown={onKeyDown}>{query.data?.results.slice(0, 4).map((v) => (
        <tr key={v.id} onClick={() => open(v)}>
          <td style={{ width: 104 }}><button type="button" className="row"
            aria-label={`Open ${v.number ?? `draft ${v.note}`}`}>{v.number ?? 'Draft'}</button></td>
          <td style={{ width: 132 }}>{showDate(v.date)}</td>
          <td>{v.note}</td>
          <td className="end" style={{ width: 150 }}>{showAmount(v.amount)}</td>
          <td style={{ width: 116 }}><span className={v.status === 'posted' ? 'pill on' : 'pill'}>{STATUS[v.status]}</span></td>
        </tr>
      ))}</tbody></table></div>
    </section>
  )
}

export function Overview() {
  const { can, organization } = useSession()
  const now = today()
  const query = useQuery({
    queryKey: ['reports', 'overview', now],
    queryFn: () => api<OverviewReport>(`reports/overview/?as_of=${now}`), placeholderData: keepPreviousData,
  })
  const data = query.data
  const most = Number(data?.top_expenses[0]?.amount) || 1
  const empty = data && !Number(data.income) && !Number(data.expense)
  return (
    <div className="page overview">
      <header><h1>Overview</h1><span className="hint">Last 12 months, in {organization.base_currency}</span></header>
      {query.error && <p className="error" role="alert">{query.error.message}</p>}
      {!data && !query.error && <p className="empty">Loading…</p>}
      {data && <>
        <dl className="tiles">
          <div className="sheet"><dt>Income</dt><dd>{showSigned(data.income)}</dd></div>
          <div className="sheet"><dt>Expenses</dt><dd>{showSigned(data.expense)}</dd></div>
          <div className="sheet"><dt>{data.profit.startsWith('-') ? 'Net loss' : 'Net profit'}</dt><dd>{showSigned(data.profit.replace('-', ''))}</dd></div>
          <div className="sheet"><dt>Assets today</dt><dd>{showSigned(data.assets)}</dd></div>
        </dl>
        <div className="charts">
          <section className="sheet" aria-label="Income and expenses">
            <div className="legend"><h2>Income and expenses</h2>
              <span><i className="swatch income" />Income</span><span><i className="swatch expense" />Expenses</span></div>
            {empty ? <p className="empty hint">Income and expenses appear here once vouchers are posted.</p>
              : <Months rows={data.months} end={now} />}
          </section>
          <section className="sheet" aria-label="Largest expenses">
            <h2>Largest expenses</h2>
            {!data.top_expenses.length && <p className="hint">No expenses yet.</p>}
            <ul className="ranks">{data.top_expenses.map((x) => (
              <li key={x.account}><Link to={`/reports?view=ledger&account=${x.account}&start=${data.start}&end=${now}`}>
                <span>{x.name}</span>{' '}<b>{showSigned(x.amount)}</b>
                <i className="bar expense" style={{ width: `${(Number(x.amount) / most) * 100}%` }} />
              </Link></li>
            ))}</ul>
          </section>
        </div>
      </>}
      {can('vouchers', 'read') && <Latest />}
    </div>
  )
}
