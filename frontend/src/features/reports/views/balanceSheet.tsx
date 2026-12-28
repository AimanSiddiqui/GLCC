import { showSigned } from '../../../shared/lib/money'
import { AsOf } from '../filters'
import { yearStart } from '../format'
import { reportQuery, type Report } from '../report'
import { statement, type Section } from './statement'

export const balanceSheet: Report<{ sections: Section[]; assets: string; funding: string }> = {
  id: 'balance',
  title: 'Balance sheet',
  dense: true,
  Filters: AsOf,
  query: ({ asOf }) => reportQuery('balance', `balance-sheet/?as_of=${asOf}`, !!asOf),
  pdf: ({ asOf }) => `balance-sheet/pdf/?as_of=${asOf}`,
  sheet: (data, { params, go }) => ({
    ...statement(data?.sections, yearStart(params.asOf), params.asOf, go),
    footer: data && <>
      <span>Assets <b>{showSigned(data.assets)}</b></span>
      <span>Liabilities and equity <b>{showSigned(data.funding)}</b></span>
    </>,
  }),
}
