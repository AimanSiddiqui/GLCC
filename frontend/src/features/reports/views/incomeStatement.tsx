import { showSigned } from '../../../shared/lib/money'
import { FromTo } from '../filters'
import { reportQuery, type Report } from '../report'
import { statement, type Section } from './statement'

export const incomeStatement: Report<{ sections: Section[]; profit: string }> = {
  id: 'income',
  title: 'Income statement',
  dense: true,
  Filters: FromTo,
  query: ({ start, end }) =>
    reportQuery('income', `income-statement/?start=${start}&end=${end}`, !!start && !!end),
  pdf: ({ start, end }) => `income-statement/pdf/?start=${start}&end=${end}`,
  sheet: (data, { params, go }) => ({
    ...statement(data?.sections, params.start, params.end, go),
    footer: data && (
      <span>{data.profit.startsWith('-') ? 'Net loss' : 'Net profit'} <b>{showSigned(data.profit.replace('-', ''))}</b></span>
    ),
  }),
}
