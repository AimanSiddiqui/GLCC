import { screen } from '@testing-library/react'
import type { Permissions } from '../../shared/session'
import { toggle } from './AccessGrid'
import { list, replies, sent, start } from '../../test/app'

const FULL: Permissions = { users: ['read', 'write', 'delete'] }
beforeEach(() => {
  Object.assign(replies, {
    'GET roles/': [200, list([])],
    'GET permissions/': [200, [
      { module: 'users', label: 'Users', actions: ['read', 'write', 'delete'] },
      { module: 'reports', label: 'Reports', actions: ['read'] },
    ]],
  })
})

test('role access grid: arrow keys and space', async () => {
  replies['POST roles/'] = [201, {}]
  const user = start('/roles', FULL)
  await user.click(await screen.findByRole('button', { name: 'New role' }))
  await screen.findByLabelText('Read Reports')
  await user.keyboard('Clerk{Tab}{ArrowRight} {ArrowDown}')
  expect(screen.getByLabelText('Write Users')).toHaveFocus() // reports has no write
  await user.keyboard('{Control>}{Enter}{/Control}')
  await screen.findByText('Role added')
  expect(sent.find((s) => s.key === 'POST roles/')?.body).toEqual({
    name: 'Clerk', permissions: { users: ['read', 'write'] },
  })
})

test('toggle keeps read as the base', () => {
  expect(toggle({}, 'users', 'delete')).toEqual({ users: ['read', 'delete'] })
  expect(toggle({ users: ['read', 'delete'] }, 'users', 'read')).toEqual({ users: [] })
  expect(toggle({ users: ['read', 'write'] }, 'users', 'write')).toEqual({ users: ['read'] })
})
