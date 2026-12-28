import type { Screen } from '../../shared/feature'
import { Periods } from './Periods'

export const periodsScreen: Screen = {
  path: '/periods', label: 'Fiscal periods', icon: 'periods', module: 'periods', Page: Periods,
}
