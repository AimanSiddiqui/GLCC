import { useLocation, useNavigate } from 'react-router'
import { showDate } from '../../shared/lib/dates'
import { showAmount } from '../../shared/lib/money'
import { ListPage } from '../../shared/records'
import { STATUS, vouchers, type Voucher } from './api'
import { StatusPill } from './StatusPill'

export function Vouchers() {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  return (
    <ListPage<Voucher> title="Vouchers" noun="voucher" module="vouchers" resource={vouchers}
      name={(v) => v.number ?? `draft ${v.note}`.trim()}
      onOpen={(v) => navigate(`/vouchers/${v?.id ?? 'new'}`, { state: { back: pathname + search } })}
      filter={{ name: 'status', label: 'Status', options: { '': 'All', ...STATUS } }}
      columns={[
        { title: 'Number', width: '15%', cell: (v) => v.number ?? 'Draft' },
        { title: 'Date', width: '14%', cell: (v) => showDate(v.date) },
        { title: 'Type', width: '13%', cell: (v) => v.type_name },
        { title: 'Note', width: '30%', cell: (v) => v.note },
        { title: 'Amount', width: '16%', end: true, cell: (v) => showAmount(v.amount) },
        { title: 'Status', width: '12%', cell: (v) => <StatusPill status={v.status} /> },
      ]} />
  )
}
