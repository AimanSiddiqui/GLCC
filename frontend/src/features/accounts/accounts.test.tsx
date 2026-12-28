import { screen, within } from '@testing-library/react'
import type { Permissions } from '../../shared/session'
import { toTree } from './tree'
import { replies, sent, start } from '../../test/app'

const account = (id: number, code: string, name: string, parent: number | null, is_postable = true) =>
  ({ id, code, name, type: 'asset' as const, parent, is_postable, is_active: true })
const CHART = [
  account(1, '1000', 'Assets', null, false), account(2, '1100', 'Current', 1, false),
  account(3, '1110', 'Cash', 2), account(4, '900', 'Suspense', null),
]
const LEDGER: Permissions = { accounts: ['read', 'write'] }

beforeEach(() => { replies['GET accounts/'] = [200, CHART] })

test('the tree keeps children under their group, whatever their codes', () => {
  const tree = toTree([...CHART, account(5, '0001', 'Odd code', 1)])
  expect(tree.map((n) => [n.name, n.depth])).toEqual([
    ['Assets', 0], ['Odd code', 1], ['Current', 1], ['Cash', 2], ['Suspense', 0],
  ])
})

test('open and close groups with the arrow keys or the mouse', async () => {
  const user = start('/accounts', LEDGER)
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
  const user = start('/accounts', LEDGER)
  await screen.findByText('Assets')
  await user.keyboard('cash')
  expect(screen.getByText('Cash')).toBeVisible()
  expect(screen.queryByText('Assets')).toBeNull()
})

test('a new account takes the type of its group and is shown', async () => {
  replies['GET accounts/'] = [200, CHART.map((a) => ({ ...a, type: 'expense' }))]
  const added = { ...account(9, '1120', 'Bank', 2), type: 'expense' }
  replies['POST accounts/'] = [201, added]
  const user = start('/accounts', LEDGER)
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
  const user = start('/accounts', LEDGER)
  await user.click(await screen.findByText('Assets'))
  const options = within(screen.getByLabelText('Group')).getAllByRole('option')
  expect(options.map((o) => o.textContent)).toEqual(['None (top level)'])
})
