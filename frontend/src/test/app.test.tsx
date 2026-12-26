import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import type { Permissions } from '../api'
import { App } from '../App'
import { createClient } from '../client'
import { toTree } from '../pages/Accounts'
import { toggle } from '../pages/Roles'
import { ToastProvider } from '../ui'

const FULL: Permissions = { users: ['read', 'write', 'delete'] }
const session = (permissions: Permissions) => ({
  authenticated: true, user: { name: 'Ada', email: 'ada@x.test' },
  organization: { name: 'Acme', base_currency: 'USD' }, role: 'Admin', permissions,
})
const departments = [1, 2, 3].map((id) => ({ id, code: `D${id}`, name: `Team ${id}`, member_count: 0 }))
const list = (results: unknown[]) => ({ count: results.length, results })

type Reply = [number, unknown]
let replies: Record<string, Reply>
let sent: { key: string; body: unknown }[]

beforeEach(() => {
  sent = []
  replies = {
    'GET auth/session/': [200, session(FULL)],
    'GET departments/': [200, list(departments)],
    'GET members/': [200, list([])],
    'GET roles/': [200, list([])],
    'GET permissions/': [200, [
      { module: 'users', label: 'Users', actions: ['read', 'write', 'delete'] },
      { module: 'reports', label: 'Reports', actions: ['read'] },
    ]],
  }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const key = `${init.method} ${url.replace('/api/', '').split('?')[0]}`
    sent.push({ key, body: init.body ? JSON.parse(init.body as string) : undefined })
    const [status, body] = replies[key] ?? [404, { detail: `No reply for ${key}` }]
    return new Response(status === 204 ? null : JSON.stringify(body), { status })
  })
})

const open = (path: string) => {
  render(
    <QueryClientProvider client={createClient()}>
      <ToastProvider><RouterProvider router={
        createMemoryRouter([{ path: '*', element: <App /> }], { initialEntries: [path] })
      } /></ToastProvider>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

test('sign in by keyboard, after a wrong password', async () => {
  replies['GET auth/session/'] = [200, { authenticated: false }]
  replies['POST auth/login/'] = [400, { detail: 'The email or password is not correct.' }]
  const user = open('/')
  await waitFor(() => expect(screen.getByLabelText('Email')).toHaveFocus())
  await user.keyboard('ada@x.test{Tab}secret{Enter}')
  expect(await screen.findByRole('alert')).toHaveTextContent('not correct')
  replies['POST auth/login/'] = [200, session(FULL)]
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('heading', { name: 'Users' })).toBeVisible()
  expect(sent.find((s) => s.key === 'POST auth/login/')?.body).toEqual({ email: 'ada@x.test', password: 'secret' })
})

test('read-only users see no way to change anything', async () => {
  replies['GET auth/session/'] = [200, session({ users: ['read'] })]
  const user = open('/departments')
  await user.click(await screen.findByText('Team 2'))
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getByLabelText('Name')).toBeDisabled()
  for (const name of ['Save', 'Delete']) expect(dialog.queryByRole('button', { name })).toBeNull()
  expect(screen.queryByRole('button', { name: 'New department' })).toBeNull()
})

test('a role without screens gets an explanation', async () => {
  replies['GET auth/session/'] = [200, session({ reports: ['read'] })]
  open('/users')
  expect(await screen.findByText(/no screens yet/)).toBeVisible()
  expect(screen.queryByRole('link')).toBeNull()
})

test('edit a department with the keyboard only', async () => {
  replies['PATCH departments/2/'] = [200, {}]
  const user = open('/departments')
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
  const user = open('/departments')
  await user.click(await screen.findByText('Team 1'))
  await user.click(screen.getByRole('button', { name: 'Delete' }))
  expect(sent.some((s) => s.key.startsWith('DELETE'))).toBe(false)
  expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'Delete' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Move its users')
})

test('field errors sit beside their field', async () => {
  replies['POST departments/'] = [400, { code: ['Another department already uses this code.'] }]
  const user = open('/departments')
  await user.click(await screen.findByRole('button', { name: 'New department' }))
  await user.keyboard('D1{Enter}')
  await waitFor(() => expect(screen.getByLabelText('Code')).toBeInvalid())
  expect(screen.getByLabelText('Code')).toHaveAccessibleDescription(/already uses/)
})

test('role access grid: arrow keys and space', async () => {
  replies['POST roles/'] = [201, {}]
  const user = open('/roles')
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

test('a user shows their role even when the role list is not there', async () => {
  replies['GET members/'] = [200, list([{
    id: 7, name: 'Bo', email: 'bo@x.test', role: 4, role_name: 'Viewer', department: 2,
    department_name: 'Finance', is_active: true, is_self: false,
  }])]
  delete replies['GET roles/']
  delete replies['GET departments/']
  const user = open('/users')
  await user.click(await screen.findByText('bo@x.test'))
  expect(screen.getByLabelText('Role')).toHaveDisplayValue('Viewer')
  expect(screen.getByLabelText('Department')).toHaveDisplayValue('Finance')
})

test('alt and a number switches screens', async () => {
  const user = open('/users')
  await screen.findByRole('heading', { name: 'Users' })
  await user.keyboard('{Alt>}3{/Alt}')
  expect(await screen.findByRole('heading', { name: 'Departments' })).toBeVisible()
})

test('an expired session returns to sign in', async () => {
  const user = open('/users')
  await screen.findByRole('heading', { name: 'Users' })
  replies['GET auth/session/'] = [200, { authenticated: false }]
  replies['GET roles/'] = [401, { detail: 'Signed out' }]
  await user.click(screen.getByRole('link', { name: 'Roles' }))
  expect(await screen.findByRole('heading', { name: /Sign in/ })).toBeVisible()
})

const account = (id: number, code: string, name: string, parent: number | null, is_postable = true) =>
  ({ id, code, name, type: 'asset' as const, parent, is_postable, is_active: true })
const CHART = [
  account(1, '1000', 'Assets', null, false), account(2, '1100', 'Current', 1, false),
  account(3, '1110', 'Cash', 2), account(4, '900', 'Suspense', null),
]
const LEDGER: Permissions = { accounts: ['read', 'write'] }

test('the tree keeps children under their group, whatever their codes', () => {
  const tree = toTree([...CHART, account(5, '0001', 'Odd code', 1)])
  expect(tree.map((n) => [n.name, n.depth])).toEqual([
    ['Assets', 0], ['Odd code', 1], ['Current', 1], ['Cash', 2], ['Suspense', 0],
  ])
})

test('open and close groups with the arrow keys or the mouse', async () => {
  replies['GET auth/session/'] = [200, session(LEDGER)]
  replies['GET accounts/'] = [200, CHART]
  const user = open('/accounts')
  await screen.findByText('Assets')
  expect(screen.queryByText('Current')).toBeNull()
  expect(screen.getByText('4 in total')).toBeVisible() // closed groups count too
  await user.keyboard('{ArrowDown}{ArrowRight}{ArrowDown}{ArrowRight}')
  expect(screen.getByText('Cash')).toBeVisible()
  await user.keyboard('{ArrowUp}{ArrowLeft}')
  expect(screen.queryByText('Current')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Expand Assets' }))
  expect(screen.getByText('Current')).toBeVisible()
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('search finds accounts inside closed groups', async () => {
  replies['GET auth/session/'] = [200, session(LEDGER)]
  replies['GET accounts/'] = [200, CHART]
  const user = open('/accounts')
  await screen.findByText('Assets')
  await user.keyboard('cash')
  expect(screen.getByText('Cash')).toBeVisible()
  expect(screen.queryByText('Assets')).toBeNull()
})

test('a new account takes the type of its group and is shown', async () => {
  replies['GET auth/session/'] = [200, session(LEDGER)]
  replies['GET accounts/'] = [200, CHART.map((a) => ({ ...a, type: 'expense' }))]
  const added = { ...account(9, '1120', 'Bank', 2), type: 'expense' }
  replies['POST accounts/'] = [201, added]
  const user = open('/accounts')
  await user.click(await screen.findByRole('button', { name: 'New account' }))
  await user.keyboard('1120{Tab}Bank')
  await user.selectOptions(
    screen.getByLabelText('Group'), screen.getByRole('option', { name: /1100 Current/ }))
  expect(screen.getByLabelText('Type')).toHaveDisplayValue('Expense')
  expect(screen.getByLabelText('Type')).toBeDisabled()
  replies['GET accounts/'] = [200, [...CHART, added]]
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Bank')).toBeVisible()
  expect(sent.find((s) => s.key === 'POST accounts/')?.body).toEqual({
    code: '1120', name: 'Bank', parent: 2, type: 'expense', is_postable: true, is_active: true,
  })
})

test('a group cannot be moved into itself', async () => {
  replies['GET auth/session/'] = [200, session(LEDGER)]
  replies['GET accounts/'] = [200, CHART]
  const user = open('/accounts')
  await user.click(await screen.findByText('Assets'))
  const options = within(screen.getByLabelText('Group')).getAllByRole('option')
  expect(options.map((o) => o.textContent)).toEqual(['None (top level)'])
})

test('an empty list offers the usual records', async () => {
  replies['GET auth/session/'] = [200, session({ voucher_types: ['read', 'write'] })]
  replies['GET voucher-types/'] = [200, list([])]
  replies['POST voucher-types/starter/'] = [201, { created: 1 }]
  const user = open('/voucher-types')
  const button = await screen.findByRole('button', { name: 'Add the usual voucher types' })
  replies['GET voucher-types/'] = [200, list([{ id: 1, code: 'PV', name: 'Payment' }])]
  await user.click(button)
  expect(await screen.findByText('Payment')).toBeVisible()
})

test('toggle keeps read as the base', () => {
  expect(toggle({}, 'users', 'delete')).toEqual({ users: ['read', 'delete'] })
  expect(toggle({ users: ['read', 'delete'] }, 'users', 'read')).toEqual({ users: [] })
  expect(toggle({ users: ['read', 'write'] }, 'users', 'write')).toEqual({ users: ['read'] })
})
