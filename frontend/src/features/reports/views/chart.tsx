import { ACCOUNT_TYPES, type Account } from '../../accounts'
import { reportQuery, type Report } from '../report'

export type Chart = (Account & { depth: number })[]
export const chartQuery = () => reportQuery<Chart>('chart', 'chart/')

export const chart: Report<Chart> = {
  id: 'chart',
  title: 'Accounts',
  query: chartQuery,
  pdf: () => 'chart/pdf/',
  sheet: (data) => ({
    heads: [
      { title: 'Code', width: '24%' }, { title: 'Account', width: '36%' }, { title: 'Type', width: '14%' },
      { title: 'Used for', width: '14%' }, { title: 'Status', width: '12%' },
    ],
    rows: data?.map((a) => ({
      key: a.id, label: a.name,
      cells: [
        <span style={{ paddingLeft: a.depth * 20 }}>{a.code}</span>, a.name, ACCOUNT_TYPES[a.type],
        a.is_postable ? 'Entries' : 'Group', a.is_active ? 'Active' : 'Off',
      ],
    })),
    empty: 'No accounts yet.',
  }),
}
