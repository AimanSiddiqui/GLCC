import type { Screen } from '../../shared/feature'
import { ReportsPage } from './ReportsPage'

export { reportLink } from './report'
export const reportsScreen: Screen = {
  path: '/reports', label: 'Reports', icon: 'reports', module: 'reports', Page: ReportsPage,
}
