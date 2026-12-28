import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { api } from '../../shared/api/http'

export type OverviewFigures = {
  start: string
  months: { month: string; income: string; expense: string }[]
  income: string
  expense: string
  profit: string
  assets: string
  top_expenses: { account: number; name: string; amount: string }[]
}
export const overviewQuery = (asOf: string) => queryOptions({
  queryKey: ['reports', 'overview', asOf],
  queryFn: () => api<OverviewFigures>(`reports/overview/?as_of=${asOf}`),
  placeholderData: keepPreviousData,
})
