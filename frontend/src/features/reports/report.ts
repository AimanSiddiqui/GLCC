import type { ComponentType, ReactNode } from 'react'
import { api } from '../../shared/api/http'
import { today } from '../../shared/lib/dates'

/** The choices behind a report. They live in the address, so every view of it is a link. */
export type Params = {
  view: string; asOf: string; start: string; end: string; account: number | null; page: number
}
type Address = Partial<{
  view: string; as_of: string; start: string; end: string; account: number; page: number
}>
/** Changes part of the address. `push` makes it a step that Back returns from. */
export type Go = (change: Address, push?: boolean) => void

export function readParams(address: URLSearchParams): Params {
  const now = today()
  return {
    view: address.get('view') ?? 'trial',
    asOf: address.get('as_of') ?? now,
    start: address.get('start') ?? `${now.slice(0, 4)}-01-01`,
    end: address.get('end') ?? now,
    account: Number(address.get('account')) || null,
    page: Math.max(1, Math.trunc(Number(address.get('page'))) || 1),
  }
}
export function changeAddress(old: URLSearchParams, change: Address): URLSearchParams {
  const next = new URLSearchParams(old)
  if (!('page' in change)) next.delete('page')
  for (const [k, v] of Object.entries(change)) next.set(k, String(v))
  return next
}
/** For other screens that lead to a report. */
export const reportLink = (to: Address) => `/reports?${changeAddress(new URLSearchParams(), to)}`

export type Row = { key: number | string; label: string; cells: ReactNode[]; open?: () => void; strong?: boolean }
export type Sheet = {
  heads: { title: string; width: string; end?: boolean }[]
  /** All rows, or one page of them if `count` says how many there are. */
  rows: Row[] | undefined
  count?: number
  empty: string
  footer?: ReactNode
}
export type Context = {
  params: Params
  go: Go
  /** Not there for users who can't see vouchers. */
  openVoucher?: (id: number) => void
}

/** One report. Add a file under views/ and list it in ReportsPage. */
export type Report<Data> = {
  id: string
  title: string
  /** Statements read better with more rows in view. */
  dense?: boolean
  Filters?: ComponentType<{ params: Params; go: Go }>
  query: (params: Params) => ReportQuery<Data>
  pdf: (params: Params) => string
  sheet: (data: Data | undefined, context: Context) => Sheet
}

type ReportQuery<Data> = {
  queryKey: readonly unknown[]
  queryFn: () => Promise<Data>
  enabled: boolean
  placeholderData: (old: Data | undefined, query?: { queryKey: readonly unknown[] }) => Data | undefined
}
/**
 * While new figures load, the old ones stay in place, but only within the same `scope`:
 * one report never fills in for another, nor one account for another.
 */
export const reportQuery = <Data,>(scope: string, path: string, enabled = true): ReportQuery<Data> => ({
  queryKey: ['reports', scope, path],
  queryFn: () => api<Data>(`reports/${path}`),
  enabled,
  placeholderData: (old, query) => (query?.queryKey[1] === scope ? old : undefined),
})
