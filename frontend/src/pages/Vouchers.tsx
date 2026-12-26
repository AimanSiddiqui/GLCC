import { useNavigate } from 'react-router'
import type { Voucher } from '../api'
import { showDate } from '../dates'
import { showAmount } from '../money'
import { ListPage } from './ListPage'
import { STATUS } from './Voucher'

export function Vouchers() {
  const navigate = useNavigate()
  return (
    <ListPage<Voucher> title="Vouchers" noun="voucher" module="vouchers" path="vouchers"
      name={(v) => v.number ?? `draft ${v.note}`.trim()}
      onOpen={(v) => navigate(`/vouchers/${v?.id ?? 'new'}`)}
      filter={{ name: 'status', label: 'Status', options: { '': 'All', ...STATUS } }}
      columns={[
        { title: 'Number', width: '15%', cell: (v) => v.number ?? 'Draft' },
        { title: 'Date', width: '14%', cell: (v) => showDate(v.date) },
        { title: 'Type', width: '13%', cell: (v) => v.type_name },
        { title: 'Note', width: '30%', cell: (v) => v.note },
        { title: 'Amount', width: '16%', end: true, cell: (v) => showAmount(v.amount) },
        { title: 'Status', width: '12%', cell: (v) => (
          <span className={v.status === 'posted' ? 'pill on' : 'pill'}>{STATUS[v.status]}</span>
        ) },
      ]} />
  )
}
