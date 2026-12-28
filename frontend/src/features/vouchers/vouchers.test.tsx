import { screen, waitFor } from '@testing-library/react'
import type { Action, Permissions } from '../../shared/session'
import type { Voucher } from './api'
import { bodyOf, choices, list, replies, sent, start } from '../../test/app'

const account = (id: number, code: string, name: string, extra = {}) =>
  ({ id, code, name, type: 'asset', parent: null, is_postable: true, is_active: true, ...extra })
const ACCOUNTS = [
  account(1, '1120', 'Bank'), account(2, '5120', 'Rent'), account(3, '5130', 'Salaries'),
  account(4, '5000', 'Expense group', { is_postable: false }), account(5, '5999', 'Old rent', { is_active: false }),
]
const line = (id: number | null, debit: string, credit: string) =>
  ({ account: id, account_code: null, account_name: null, description: '', debit, credit })
const draft: Voucher = {
  id: 7, type: 1, type_name: 'Payment', number: null, date: '2026-03-15', reference: '', note: 'Rent',
  status: 'draft', version: 3, amount: '100.00', lines: [line(2, '100.00', '0.00'), line(1, '0.00', '90.00')],
  reverses: null, reverses_number: null, reversed_by_number: null, created_by: 'Ada', posted_by: null,
}
const posted: Voucher = { ...draft, status: 'posted', number: 'PV-0001', posted_by: 'Ada',
  lines: [line(2, '100.00', '0.00'), line(1, '0.00', '100.00')] }

const may = (...actions: Action[]): Permissions => ({ vouchers: ['read', ...actions], accounts: ['read'] })
beforeEach(() => {
  Object.assign(replies, {
    'GET voucher-types/': [200, list([{ id: 1, code: 'PV', name: 'Payment' }])],
    'GET accounts/': [200, ACCOUNTS],
    'GET vouchers/': [200, list([draft])],
    'GET vouchers/7/': [200, draft],
  })
})

test('enter and post a voucher with the keyboard only', async () => {
  const user = start('/vouchers/new', may('write', 'post'), {
    'POST vouchers/': [201, { ...posted, id: 8 }], 'GET vouchers/8/': [200, { ...posted, id: 8 }],
  })
  await waitFor(() => expect(screen.getAllByLabelText('Account')[0]).toHaveFocus())
  await user.keyboard('rent')
  expect(choices()).toEqual(['5120Rent'])
  await user.keyboard('{Enter}March rent{Enter}1500.5{Enter}')
  expect(screen.getAllByLabelText('Debit')[0]).toHaveValue('1,500.50')
  expect(screen.getByText('Out by 1,500.50')).toBeVisible()
  await user.keyboard('{Enter}bank{Enter}{Enter}{Enter}1,500.50{Control>}{Enter}{/Control}')
  expect(await screen.findByRole('heading', { name: 'Payment voucher PV-0001' })).toBeVisible()
  expect(bodyOf('POST vouchers/')).toMatchObject({ type: 1, post: true, lines: [
    { account: 2, description: 'March rent', debit: '1500.50', credit: '0.00' },
    { account: 1, description: '', debit: '0.00', credit: '1500.50' },
  ] })
  await waitFor(() => expect(screen.getByRole('button', { name: 'New voucher' })).toHaveFocus())
})

test('codes that start with what was typed come first', async () => {
  const user = start('/vouchers/new', may('write'), {
    'GET accounts/': [200, [account(1, '1120', 'Bank'), account(2, '2011', 'Loan'), account(3, '20', 'Tax')]],
  })
  await waitFor(() => expect(screen.getAllByLabelText('Account')[0]).toHaveFocus())
  await user.keyboard('20')
  expect(choices())
    .toEqual(['2011Loan', '20Tax', '1120Bank'])
})

test('an unbalanced voucher is not sent, but can be saved as a draft', async () => {
  const user = start('/vouchers/7', may('write', 'post'), { 'PATCH vouchers/7/': [200, { ...draft, version: 4 }] })
  await user.click(await screen.findByRole('button', { name: 'Post voucher' }))
  expect(screen.getByRole('alert')).toHaveTextContent('must match')
  expect(sent.some((s) => s.key.startsWith('P'))).toBe(false)
  await user.click(screen.getByRole('button', { name: 'Save draft' }))
  expect(await screen.findByText('Draft saved')).toBeVisible()
  expect(bodyOf('PATCH vouchers/7/')).toMatchObject({ version: 3, post: false })
  await user.click(document.body) // shortcuts don't depend on the focus
  await user.keyboard('{Control>}s{/Control}')
  await waitFor(() => expect(sent.filter((s) => s.key === 'PATCH vouchers/7/')).toHaveLength(2))
  expect(sent.findLast((s) => s.key === 'PATCH vouchers/7/')?.body.version).toBe(4)
})

test('typing one side clears the other, and bad amounts are caught', async () => {
  const user = start('/vouchers/7', may('write', 'post'))
  const credit = (await screen.findAllByLabelText('Credit'))[0]!
  await user.click(credit)
  await user.keyboard('5')
  expect(screen.getAllByLabelText('Debit')[0]).toHaveValue('')
  await user.keyboard('x')
  expect(credit).toBeInvalid()
  await user.click(screen.getByRole('button', { name: 'Save draft' }))
  expect(screen.getByRole('alert')).toHaveTextContent("Line 1 has an amount that isn't valid")
})

test('leaving with unsaved changes asks first', async () => {
  const user = start('/vouchers/7', may('write'))
  await user.type(await screen.findByLabelText('Note'), '!')
  await user.click(screen.getByRole('link', { name: 'Accounts' }))
  expect(await screen.findByText('Leave without saving?')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Stay' }))
  expect(screen.getByLabelText('Note')).toHaveValue('Rent!')
  await user.keyboard('{Escape}')
  await user.click(await screen.findByRole('button', { name: 'Leave' }))
  expect(await screen.findByRole('heading', { name: 'Vouchers' })).toBeVisible()
})

test('someone who may post but not write posts the version they see', async () => {
  const balanced = { ...draft, lines: posted.lines }
  const user = start('/vouchers/7', may('post'), {
    'GET vouchers/7/': [200, balanced], 'POST vouchers/7/post/': [409, { detail: 'Someone else changed this voucher.' }],
  })
  expect(await screen.findByLabelText('Note')).toHaveAttribute('readonly')
  expect(screen.queryByRole('button', { name: /Save|Add line|Remove|Delete/ })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Post voucher' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed')
  expect(bodyOf('POST vouchers/7/post/')).toEqual({ version: 3 })
})

test('someone who may write but not post has no post button or shortcut', async () => {
  const user = start('/vouchers/7', may('write'))
  await user.click(await screen.findByLabelText('Note'))
  await user.keyboard('{Control>}{Enter}{/Control}{F9}')
  expect(screen.queryByRole('button', { name: 'Post voucher' })).toBeNull()
  expect(sent.some((s) => s.key.startsWith('P'))).toBe(false)
})

test('a posted voucher is read-only and can be reversed', async () => {
  const user = start('/vouchers/7', may('write', 'delete', 'post'), {
    'GET vouchers/7/': [200, posted], 'POST vouchers/7/reverse/': [201, { ...posted, id: 9, number: 'PV-0002', reverses: 7 }],
    'GET vouchers/9/': [200, { ...posted, id: 9, number: 'PV-0002', reverses: 7, reverses_number: 'PV-0001' }],
  })
  await user.click(await screen.findByRole('button', { name: 'Reverse' }))
  expect(screen.queryByRole('button', { name: /Save draft|^Delete|Remove/ })).toBeNull()
  await user.clear(screen.getByLabelText('Date of the reversal'))
  await user.type(screen.getByLabelText('Date of the reversal'), '2026-04-01')
  await user.keyboard('{Enter}')
  expect(await screen.findByText('Reverses PV-0001')).toBeVisible()
  expect(bodyOf('POST vouchers/7/reverse/')).toEqual({ date: '2026-04-01' })
  expect(screen.queryByRole('button', { name: 'Reverse' })).toBeNull()
})

test('long vouchers are shown in pages of lines', async () => {
  const user = start('/vouchers/new', may('write'))
  await screen.findAllByLabelText('Account')
  for (let i = 0; i < 5; i++) await user.keyboard('{F4}')
  expect(screen.getByText('Lines 7–7 of 7')).toBeVisible()
  expect(screen.getAllByLabelText('Account')).toHaveLength(1)
  await waitFor(() => expect(screen.getByLabelText('Account')).toHaveFocus())
  await user.keyboard('{F8}')
  expect(screen.getAllByLabelText('Account')).toHaveLength(6)
  await waitFor(() => expect(screen.getAllByLabelText('Account')[5]).toHaveFocus())
})

test('back returns to the same place in the list', async () => {
  const user = start('/vouchers?status=draft&page=2', may(), { 'GET vouchers/': [200, { count: 20, results: [draft] }] })
  await user.click(await screen.findByText('Rent'))
  await screen.findByRole('heading', { name: 'Payment voucher' })
  await user.keyboard('{Escape}')
  expect(await screen.findByText('Page 2 of 3')).toBeVisible()
  expect(screen.getByLabelText('Status')).toHaveDisplayValue('Draft')
})
