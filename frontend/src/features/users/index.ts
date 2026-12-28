import type { Screen } from '../../shared/feature'
import { Users } from './Users'

export const usersScreen: Screen = {
  path: '/users', label: 'Users', icon: 'users', module: 'users', Page: Users,
}
