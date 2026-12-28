import { useQuery } from '@tanstack/react-query'
import type { KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import { showDate } from '../../shared/lib/dates'
import { showAmount } from '../../shared/lib/money'
import { moveFocus } from '../../shared/ui'
import { StatusPill, vouchers, type Voucher } from '../vouchers'

export function Latest() {
  const navigate = useNavigate()
  const query = useQuery(vouchers.page({ page_size: 4 }))
  const open = (v: Voucher) => navigate(`/vouchers/${v.id}`, { state: { back: '/overview' } })
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    moveFocus(e.currentTarget, '.row', step)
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
          <td style={{ width: 116 }}><StatusPill status={v.status} /></td>
        </tr>
      ))}</tbody></table></div>
    </section>
  )
}
