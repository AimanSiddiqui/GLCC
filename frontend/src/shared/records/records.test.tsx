import { screen, waitFor, within } from '@testing-library/react'
import type { Permissions } from '../../shared/session'
import { list, replies, sent, start } from '../../test/app'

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

test('read-only users see no way to change anything', async () => {
  const user = start('/departments', { users: ['read'] })
  await user.click(await screen.findByText('Team 2'))
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getByLabelText('Name')).toBeDisabled()
  for (const name of ['Save', 'Delete']) expect(dialog.queryByRole('button', { name })).toBeNull()
  expect(screen.queryByRole('button', { name: 'New department' })).toBeNull()
})

test('edit a department with the keyboard only', async () => {
  replies['PATCH departments/2/'] = [200, {}]
  const user = start('/departments', FULL)
  await screen.findByText('Team 2')
  await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
  expect(screen.getByLabelText('Code')).toHaveValue('D2')
  await user.tab()
  await user.clear(screen.getByLabelText('Name'))
  await user.keyboard('Finance{Enter}')
  expect(await screen.findByText('Department saved')).toBeVisible()
  expect(sent.find((s) => s.key === 'PATCH departments/2/')?.body).toEqual({ code: 'D2', name: 'Finance' })
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('deleting asks first, and a refusal is shown', async () => {
  replies['DELETE departments/1/'] = [400, { detail: 'Move its users to another department first.' }]
  const user = start('/departments', FULL)
  await user.click(await screen.findByText('Team 1'))
  await user.click(screen.getByRole('button', { name: 'Delete' }))
  expect(sent.some((s) => s.key.startsWith('DELETE'))).toBe(false)
  expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'Delete' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Move its users')
})

test('field errors sit beside their field', async () => {
  replies['POST departments/'] = [400, { code: ['Another department already uses this code.'] }]
  const user = start('/departments', FULL)
  await user.click(await screen.findByRole('button', { name: 'New department' }))
  await user.keyboard('D1{Enter}')
  await waitFor(() => expect(screen.getByLabelText('Code')).toBeInvalid())
  expect(screen.getByLabelText('Code')).toHaveAccessibleDescription(/already uses/)
})

test('an empty list offers the usual records', async () => {
  replies['GET voucher-types/'] = [200, list([])]
  replies['POST voucher-types/starter/'] = [201, { created: 1 }]
  const user = start('/voucher-types', { voucher_types: ['read', 'write'] })
  const button = await screen.findByRole('button', { name: 'Add the usual voucher types' })
  replies['GET voucher-types/'] = [200, list([{ id: 1, code: 'PV', name: 'Payment' }])]
  await user.click(button)
  expect(await screen.findByText('Payment')).toBeVisible()
})

const many = { count: 20, results: departments }
const lastList = () => sent.findLast((s) => s.key === 'GET departments/')!.url

test('a reload or a link returns to the same rows, and the menu starts afresh', async () => {
  const user = start('/departments?q=team&page=2', FULL, { 'GET departments/': [200, many] })
  expect(await screen.findByText('Page 2 of 3')).toBeVisible()
  expect(screen.getByRole('searchbox')).toHaveValue('team')
  expect(lastList()).toContain('q=team&page=2')
  await user.type(screen.getByRole('searchbox'), 's')
  expect(await screen.findByText('Page 1 of 3')).toBeVisible()
  await waitFor(() => expect(lastList()).toContain('q=teams&page=1'))
  await user.click(screen.getByRole('link', { name: 'Departments' }))
  await waitFor(() => expect(screen.getByRole('searchbox')).toHaveValue(''))
})

test('a change loads what is on screen again', async () => {
  replies['PATCH departments/1/'] = [200, {}]
  const user = start('/departments', FULL)
  await user.click(await screen.findByText('Team 1'))
  replies['GET departments/'] = [200, list([{ id: 1, code: 'D1', name: 'Renamed' }])]
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Renamed')).toBeVisible()
})
