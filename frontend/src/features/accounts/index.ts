import type { Screen } from '../../shared/feature'
import { Accounts } from './Accounts'

export { AccountPicker } from './AccountPicker'
export { ACCOUNT_TYPES, accounts, type Account, type AccountType } from './api'
export const accountsScreen: Screen = {
  path: '/accounts', label: 'Accounts', icon: 'accounts', module: 'accounts', Page: Accounts,
}
