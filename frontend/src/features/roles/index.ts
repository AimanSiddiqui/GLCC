import type { Screen } from '../../shared/feature'
import { Roles } from './Roles'

export { roles, type Role } from './Roles'
export const rolesScreen: Screen = {
  path: '/roles', label: 'Roles', icon: 'roles', module: 'users', Page: Roles,
}
