import type { Screen } from '../../shared/feature'
import { Overview } from './Overview'

export const overviewScreen: Screen = {
  path: '/overview', label: 'Overview', icon: 'overview', module: 'reports', Page: Overview,
}
