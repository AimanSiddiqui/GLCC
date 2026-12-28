import { screen } from '@testing-library/react'
import type { Permissions } from '../shared/session'
import { list, replies, start } from '../test/app'

const FULL: Permissions = { users: ['read', 'write', 'delete'] }
const departments = [1, 2, 3].map((id) => ({ id, code: `D${id}`, name: `Team ${id}`, member_count: 0 }))
beforeEach(() => {
  Object.assign(replies, {
    'GET departments/': [200, list(departments)], 'GET members/': [200, list([])], 'GET roles/': [200, list([])],
    'GET permissions/': [200, [
      { module: 'users', label: 'Users', actions: ['read', 'write', 'delete'] },
      { module: 'reports', label: 'Reports', actions: ['read'] },
    ]],
  })
})

test('a role without screens gets an explanation', async () => {
  start('/users', {})
  expect(await screen.findByText(/no screens yet/)).toBeVisible()
  expect(screen.queryByRole('link')).toBeNull()
})

test('alt and a number switches screens', async () => {
  const user = start('/users', FULL)
  await screen.findByRole('heading', { name: 'Users' })
  await user.keyboard('{Alt>}3{/Alt}')
  expect(await screen.findByRole('heading', { name: 'Departments' })).toBeVisible()
})

test('Alt+0 opens the tenth screen', async () => {
  const all: Permissions = { reports: ['read'], vouchers: ['read'], accounts: ['read'], voucher_types: ['read'], periods: ['read'], audit: ['read'], users: ['read'] }
  const user = start('/vouchers', all, { 'GET vouchers/': [200, list([])] })
  await screen.findByRole('heading', { name: 'Vouchers' })
  await user.keyboard('{Alt>}0{/Alt}')
  expect(await screen.findByRole('heading', { name: 'Departments' })).toBeVisible()
})

test('a screen that breaks leaves the menu working', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const user = start('/departments', FULL, { 'GET departments/': [200, { count: 1, results: [null] }] })
  expect(await screen.findByText(/This screen stopped working/)).toBeVisible()
  await user.click(screen.getByRole('link', { name: 'Users' }))
  expect(await screen.findByRole('heading', { name: 'Users' })).toBeVisible()
})
