import { showAmount } from '../../../shared/lib/money'
import { ACCOUNT_TYPES, type AccountType } from '../../accounts'
import { AsOf } from '../filters'
import { amount, yearStart } from '../format'
import { reportQuery, type Report } from '../report'

type TrialBalance = {
  rows: { account: number; code: string; name: string; type: AccountType; debit: string; credit: string }[]
  debit: string
  credit: string
}

export const trialBalance: Report<TrialBalance> = {
  id: 'trial',
  title: 'Trial balance',
  Filters: AsOf,
  query: ({ asOf }) => reportQuery('trial', `trial-balance/?as_of=${asOf}`, !!asOf),
  pdf: ({ asOf }) => `trial-balance/pdf/?as_of=${asOf}`,
  sheet: (data, { params, go }) => ({
    heads: [
      { title: 'Code', width: '12%' }, { title: 'Account', width: '36%' }, { title: 'Type', width: '14%' },
      { title: 'Debit', width: '19%', end: true }, { title: 'Credit', width: '19%', end: true },
    ],
    rows: data?.rows.map((r) => ({
      key: r.account, label: `Open the ledger of ${r.name}`,
      cells: [r.code, r.name, ACCOUNT_TYPES[r.type], amount(r.debit), amount(r.credit)],
      open: () => go({
        view: 'ledger', account: r.account, start: yearStart(params.asOf), end: params.asOf,
      }, true),
    })),
    empty: 'Nothing was posted up to this date.',
    footer: data && <>
      <span>Debit <b>{showAmount(data.debit)}</b></span>
      <span>Credit <b>{showAmount(data.credit)}</b></span>
    </>,
  }),
}
