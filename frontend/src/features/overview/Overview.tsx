import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { today } from '../../shared/lib/dates'
import { showSigned } from '../../shared/lib/money'
import { useSession } from '../../shared/session'
import { reportLink } from '../reports'
import { overviewQuery } from './api'
import { Latest } from './Latest'
import { Months } from './Months'
import './overview.css'

export function Overview() {
  const { can, organization } = useSession()
  const now = today()
  const query = useQuery(overviewQuery(now))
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
              <li key={x.account}><Link to={reportLink({ view: 'ledger', account: x.account, start: data.start, end: now })}>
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
