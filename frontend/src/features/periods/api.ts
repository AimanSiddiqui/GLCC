import { queryOptions } from '@tanstack/react-query'
import { api } from '../../shared/api/http'
import { resource } from '../../shared/api/resource'

export type Period = { id: number; name: string; start: string; end: string; is_closed: boolean }
export type YearEndPlan = {
  last: { date: string; voucher: number; number: string } | null
  ends: string[]
  end: string | null
  accounts: { id: number; label: string }[]
  types: { id: number; label: string }[]
  account: number | null
  type: number | null
  income: string
  expense: string
  profit: string
  drafts: number
  open_periods: number
}
type Posted = { voucher: number; number: string }

export const periods = resource<Period>('periods')

export const yearEnd = {
  /** What closing at `end` would do, or at the day the server suggests. */
  plan: (end?: string) => queryOptions({
    queryKey: ['periods', 'year-end', end],
    queryFn: () => api<YearEndPlan>(`periods/year-end/${end ? `?end=${end}` : ''}`),
    // Old figures must never sit under a newly chosen date, but the form may stay in place.
    placeholderData: (old: YearEndPlan | undefined) => old,
    staleTime: 0,
  }),
  /** `profit` is the figure on screen. The server refuses if it has changed since. */
  close: (body: { end: string; account: string | null; type: string | null; profit: string }) =>
    api<Posted>('periods/close-year/', 'POST', body),
  undo: (voucher: number) => api<Posted>('periods/undo-close-year/', 'POST', { voucher }),
}
