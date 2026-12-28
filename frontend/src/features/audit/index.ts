import type { Screen } from '../../shared/feature'
import { Audit } from './Audit'

export const auditScreen: Screen = {
  path: '/audit', label: 'Audit log', icon: 'audit', module: 'audit', Page: Audit,
}
