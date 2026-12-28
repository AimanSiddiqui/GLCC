import { useRef, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { showSigned } from '../../shared/lib/money'
import { moveFocus } from '../../shared/ui'
import { reportLink } from '../reports'
import type { OverviewFigures } from './api'
import { showTick, ticks } from './ticks'

const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return `${month.slice(0, 8)}${new Date(y, m, 0).getDate()}`
}
const monthName = (month: string, style: 'short' | 'long') =>
  new Date(month + 'T00:00:00').toLocaleDateString('en-GB', style === 'long' ? { month: 'long', year: 'numeric' } : { month: 'short' })

/** Income and expenses side by side. Each month opens its income statement. */
export function Months({ rows, end }: { rows: OverviewFigures['months']; end: string }) {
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
    moveFocus(box.current, 'a', step)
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
              to={reportLink({ view: 'income', start: r.month, end: monthEnd(r.month) < end ? monthEnd(r.month) : end })}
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
