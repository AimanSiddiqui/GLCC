import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { showDate } from '../../../shared/lib/dates'
import { AccountPicker } from '../../accounts'
import { FromTo } from '../filters'
import { amount, balance } from '../format'
import { reportQuery, type Go, type Params, type Report } from '../report'
import { ROWS } from '../size'
import { chartQuery } from './chart'

type GeneralLedger = {
  opening: string
  closing: string
  count: number
  rows: {
    id: number; voucher: number; date: string; number: string; description: string
    debit: string; credit: string; balance: string
  }[]
}
const choice = ({ account, start, end }: Params) => `account=${account}&start=${start}&end=${end}`

function Filters({ params, go }: { params: Params; go: Go }) {
  const accounts = useQuery(chartQuery())
  // A new key empties the picker after a choice.
  const [round, setRound] = useState(0)
  return <>
    <div className="labelled"><span>Account</span>
      <AccountPicker key={round} accounts={accounts.data ?? []} value={params.account} disabled={!accounts.data}
        inactive onPick={(id) => id && go({ account: id })} onNext={() => setRound((n) => n + 1)} />
      {accounts.error && <span className="error" role="alert">{accounts.error.message}</span>}
    </div>
    <FromTo params={params} go={go} />
  </>
}

export const generalLedger: Report<GeneralLedger> = {
  id: 'ledger',
  title: 'Ledger',
  Filters,
  query: (params) => reportQuery(
    `ledger ${choice(params)}`,
    `general-ledger/?${choice(params)}&page=${params.page}&page_size=${ROWS}`,
    !!params.account && !!params.start && !!params.end,
  ),
  pdf: (params) => `general-ledger/pdf/?${choice(params)}`,
  sheet: (data, { params, openVoucher }) => ({
    heads: [
      { title: 'Date', width: '13%' }, { title: 'Voucher', width: '12%' }, { title: 'Description', width: '27%' },
      { title: 'Debit', width: '15%', end: true }, { title: 'Credit', width: '15%', end: true },
      { title: 'Balance', width: '18%', end: true },
    ],
    rows: params.account ? data?.rows.map((r) => ({
      key: r.id, label: `Open ${r.number}`,
      cells: [showDate(r.date), r.number, r.description, amount(r.debit), amount(r.credit), balance(r.balance)],
      open: openVoucher && (() => openVoucher(r.voucher)),
    })) : [],
    count: data?.count ?? 0,
    empty: params.account ? 'Nothing was posted between these dates.' : 'Choose an account to see its entries.',
    footer: data && <>
      <span>Opening <b>{balance(data.opening)}</b></span>
      <span>Closing <b>{balance(data.closing)}</b></span>
    </>,
  }),
}
