import { queryOptions } from '@tanstack/react-query'
import { api } from '../../shared/api/http'
import { resource } from '../../shared/api/resource'

export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense'
export type Account = {
  id: number
  code: string
  name: string
  type: AccountType
  parent: number | null
  is_postable: boolean
  is_active: boolean
}
export const ACCOUNT_TYPES: Record<AccountType, string> = {
  asset: 'Asset', liability: 'Liability', equity: 'Equity', income: 'Income', expense: 'Expense',
}

export const accounts = {
  ...resource<Account>('accounts'),
  // The server sends the whole chart at once, without pages.
  all: () => queryOptions({ queryKey: ['accounts', 'all'], queryFn: () => api<Account[]>('accounts/') }),
}
