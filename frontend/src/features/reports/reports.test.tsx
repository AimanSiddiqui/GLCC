import { screen, waitFor } from '@testing-library/react'
import type { Permissions } from '../../shared/session'
import { balance } from './format'
import { list, replies, start } from '../../test/app'

const account = (id: number, code: string, name: string, extra = {}) =>
  ({ id, code, name, type: 'asset', parent: null, is_postable: true, is_active: true, ...extra })
const ACCOUNTS = [
  account(1, '1120', 'Bank'), account(2, '5120', 'Rent'), account(3, '5130', 'Salaries'),
  account(4, '5000', 'Expense group', { is_postable: false }), account(5, '5999', 'Old rent', { is_active: false }),
]
const VOUCHER = {
  id: 7, type: 1, type_name: 'Payment', number: 'PV-0001', date: '2026-03-15', reference: '', note: 'Rent', status: 'posted',
  version: 3, amount: '100.00', lines: [], reverses: null, reverses_number: null, reversed_by_number: null, created_by: 'Ada', posted_by: 'Ada',
}
const READ: Permissions = { reports: ['read'], vouchers: ['read'] }
beforeEach(() => {
  Object.assign(replies, {
    'GET reports/trial-balance/': [200, { debit: '100.00', credit: '100.00', rows: [
    { account: 2, code: '5120', name: 'Rent', type: 'expense', debit: '100.00', credit: '0.00' },
    { account: 1, code: '1120', name: 'Bank', type: 'asset', debit: '0.00', credit: '100.00' },
  ] }],
    'GET reports/chart/': [200, ACCOUNTS.map((a) => ({ ...a, depth: 0 }))],
    'GET reports/general-ledger/': [200, { opening: '0.00', closing: '100.00', count: 1, rows: [
    { id: 1, voucher: 7, date: '2026-03-15', number: 'PV-0001', description: 'Rent', debit: '100.00', credit: '0.00', balance: '100.00' },
  ] }],
    'GET vouchers/7/': [200, VOUCHER],
    'GET voucher-types/': [200, list([{ id: 1, code: 'PV', name: 'Payment' }])],
    'GET accounts/': [200, ACCOUNTS],
  })
})

test('from the trial balance to a voucher and back, by keyboard', async () => {
  const user = start('/reports?as_of=2026-12-31', READ)
  await screen.findByText('Rent')
  await user.keyboard('{ArrowDown}{Enter}')
  expect(await screen.findByText('PV-0001')).toBeVisible()
  expect(screen.getByLabelText('Account')).toHaveValue('5120  Rent')
  expect(screen.getByLabelText('To')).toHaveValue('2026-12-31')
  await user.keyboard('{ArrowDown}{Enter}') // the focused row is gone, the keys still work
  await screen.findByRole('heading', { name: /PV-0001/ })
  await user.keyboard('{Escape}')
  expect(await screen.findByLabelText('Account')).toHaveValue('5120  Rent')
})

test('statements lead to the ledger, and a loss is called a loss', async () => {
  const row = (id: number | null, name: string, amount: string, is_group = false) =>
    ({ id, code: '', name, depth: 1, is_group, amount })
  const user = start('/reports?view=income&start=2026-01-01&end=2026-06-30', READ, {
    'GET reports/income-statement/': [200, { profit: '-100.00', sections: [
      { type: 'income', total: '0.00', rows: [] }, { type: 'expense', total: '100.00', rows: [row(2, 'Rent', '100.00')] } ] }],
    'GET reports/balance-sheet/': [200, { assets: '-100.00', funding: '-100.00', sections: [
      { type: 'asset', total: '-100.00', rows: [row(1, 'Bank', '-100.00')] },
      { type: 'equity', total: '-100.00', rows: [row(null, 'Profit not closed yet', '-100.00')] } ] }],
  })
  expect(await screen.findByText('Net loss')).toHaveTextContent('Net loss 100.00')
  await user.click(screen.getByRole('tab', { name: 'Balance sheet' }))
  expect(await screen.findByText('Profit not closed yet')).toBeVisible()
  expect(screen.queryByRole('button', { name: /not closed yet/ })).toBeNull()
  expect(screen.getByText('Liabilities and equity')).toHaveTextContent('−100.00')
  await user.click(screen.getByRole('tab', { name: 'Income statement' }))
  await screen.findByText('Rent')
  await user.keyboard('{ArrowDown}{Enter}')
  expect(await screen.findByText('PV-0001')).toBeVisible()
  expect(screen.getByLabelText('To')).toHaveValue('2026-06-30')
})

test('the ledger offers switched-off accounts, but no groups', async () => {
  const user = start('/reports?view=ledger', READ)
  expect(await screen.findByText('Choose an account to see its entries.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Download PDF' })).toBeDisabled()
  await waitFor(() => expect(screen.getByLabelText('Account')).not.toHaveAttribute('readonly'))
  await user.click(screen.getByLabelText('Account'))
  await user.keyboard('5')
  expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['5120Rent', '5130Salaries', '5999Old rent'])
  await user.click(screen.getByText('Old rent'))
  expect(await screen.findByText('PV-0001')).toBeVisible()
})

test('a refused PDF is explained', async () => {
  const user = start('/reports', READ, { 'GET reports/trial-balance/pdf/': [400, { detail: 'Choose shorter dates.' }] })
  await screen.findByText('Rent')
  await user.click(screen.getByRole('button', { name: 'Download PDF' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose shorter dates.')
})

test('balances say which side they are on', () => {
  expect(['100.00', '-1234.50', '0.00'].map(balance)).toEqual(['100.00 Dr', '1,234.50 Cr', '0.00'])
})
