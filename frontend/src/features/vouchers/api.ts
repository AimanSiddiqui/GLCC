import { resource } from '../../shared/api/resource'

export type VoucherLine = {
  account: number | null
  account_code: string | null
  account_name: string | null
  description: string
  debit: string
  credit: string
}
export type VoucherStatus = 'draft' | 'posted' | 'reversed'
export type Voucher = {
  id: number
  type: number
  type_name: string
  number: string | null
  date: string
  reference: string
  note: string
  status: VoucherStatus
  version: number
  amount: string
  lines: VoucherLine[]
  reverses: number | null
  reverses_number: string | null
  reversed_by_number: string | null
  is_closing?: boolean
  created_by: string
  posted_by: string | null
}
export const STATUS: Record<VoucherStatus, string> = {
  draft: 'Draft', posted: 'Posted', reversed: 'Reversed',
}

const base = resource<Voucher>('vouchers')
export const vouchers = {
  ...base,
  /** Posts a draft as it is. `version` is the one on screen. */
  post: (id: number, version: number | undefined) => base.act(id, 'post', { version }),
  /** Answers with the new voucher that undoes this one. */
  reverse: (id: number, date: string | null) => base.act(id, 'reverse', { date }),
}
