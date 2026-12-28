import { accountsScreen } from '../features/accounts'
import { auditScreen } from '../features/audit'
import { departmentsScreen } from '../features/departments'
import { overviewScreen } from '../features/overview'
import { periodsScreen } from '../features/periods'
import { reportsScreen } from '../features/reports'
import { rolesScreen } from '../features/roles'
import { usersScreen } from '../features/users'
import { voucherTypesScreen } from '../features/voucher-types'
import { vouchersScreen } from '../features/vouchers'
import type { Screen } from '../shared/feature'

/** The menu. Alt+1 to Alt+9 and Alt+0 follow this order. A new feature needs one line here. */
export const SCREENS: Screen[] = [
  overviewScreen, vouchersScreen, accountsScreen, voucherTypesScreen, periodsScreen,
  reportsScreen, auditScreen, usersScreen, rolesScreen, departmentsScreen,
]
