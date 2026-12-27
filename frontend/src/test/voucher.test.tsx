import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import type { Action, Voucher } from '../api'
import { App } from '../App'
import { ticks } from '../chart'
import { createClient } from '../client'
import { formatAmount, parseAmount, toServer } from '../money'
import { changes } from '../pages/Audit'
import { balance } from '../pages/Reports'
import { ToastProvider } from '../ui'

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

let replies: Record<string, [number, unknown]>
let sent: { key: string; body: any }[]
function start(path: string, actions: Action[], more: typeof replies = {}) {
  sent = []
  replies = {
    'GET auth/session/': [200, {
      authenticated: true, user: { name: 'Ada', email: 'a@x.test' }, role: 'X',
      organization: { name: 'Acme', base_currency: 'USD' },
      permissions: { vouchers: ['read', ...actions], accounts: ['read'] },
    }],
    'GET voucher-types/': [200, { count: 1, results: [{ id: 1, code: 'PV', name: 'Payment' }] }],
    'GET accounts/': [200, ACCOUNTS],
    'GET vouchers/': [200, { count: 1, results: [draft] }],
    'GET vouchers/7/': [200, draft],
    ...more,
  }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const key = `${init.method} ${url.replace('/api/', '').split('?')[0]}`
    sent.push({ key, body: init.body ? JSON.parse(init.body as string) : undefined })
    const [status, body] = replies[key] ?? [404, { detail: `No reply for ${key}` }]
    return new Response(status === 204 ? null : JSON.stringify(body), { status })
  })
  render(
    <QueryClientProvider client={createClient()}><ToastProvider><RouterProvider router={
      createMemoryRouter([{ path: '*', element: <App /> }], { initialEntries: [path] })
    } /></ToastProvider></QueryClientProvider>,
  )
  return userEvent.setup()
}
const body = (key: string) => sent.find((s) => s.key === key)?.body

test('amounts are read and shown exactly', () => {
  expect(['1,234.5', '.05', '', '7', '0.1'].map(parseAmount)).toEqual([123450n, 5n, 0n, 700n, 10n])
  for (const bad of ['1.234', 'x', '-5', '.', '1e3', '12345678901234']) expect(parseAmount(bad)).toBeNull()
  expect(formatAmount(999999999999999n)).toBe('9,999,999,999,999.99')
  expect(formatAmount(5n)).toBe('0.05')
  expect(toServer(123450n)).toBe('1234.50')
})

test('enter and post a voucher with the keyboard only', async () => {
  const user = start('/vouchers/new', ['write', 'post'], {
    'POST vouchers/': [201, { ...posted, id: 8 }], 'GET vouchers/8/': [200, { ...posted, id: 8 }],
  })
  await waitFor(() => expect(screen.getAllByLabelText('Account')[0]).toHaveFocus())
  await user.keyboard('rent')
  expect(screen.getAllByRole('option').filter((o) => o.closest('[role=listbox]')).map((o) => o.textContent)).toEqual(['5120Rent'])
  await user.keyboard('{Enter}March rent{Enter}1500.5{Enter}')
  expect(screen.getAllByLabelText('Debit')[0]).toHaveValue('1,500.50')
  expect(screen.getByText('Out by 1,500.50')).toBeVisible()
  await user.keyboard('{Enter}bank{Enter}{Enter}{Enter}1,500.50{Control>}{Enter}{/Control}')
  expect(await screen.findByRole('heading', { name: 'Payment voucher PV-0001' })).toBeVisible()
  expect(body('POST vouchers/')).toMatchObject({ type: 1, post: true, lines: [
    { account: 2, description: 'March rent', debit: '1500.50', credit: '0.00' },
    { account: 1, description: '', debit: '0.00', credit: '1500.50' },
  ] })
  await waitFor(() => expect(screen.getByRole('button', { name: 'New voucher' })).toHaveFocus())
})

test('codes that start with what was typed come first', async () => {
  const user = start('/vouchers/new', ['write'], {
    'GET accounts/': [200, [account(1, '1120', 'Bank'), account(2, '2011', 'Loan'), account(3, '20', 'Tax')]],
  })
  await waitFor(() => expect(screen.getAllByLabelText('Account')[0]).toHaveFocus())
  await user.keyboard('20')
  expect(screen.getAllByRole('option').filter((o) => o.closest('[role=listbox]')).map((o) => o.textContent))
    .toEqual(['2011Loan', '20Tax', '1120Bank'])
})

test('an unbalanced voucher is not sent, but can be saved as a draft', async () => {
  const user = start('/vouchers/7', ['write', 'post'], { 'PATCH vouchers/7/': [200, { ...draft, version: 4 }] })
  await user.click(await screen.findByRole('button', { name: 'Post voucher' }))
  expect(screen.getByRole('alert')).toHaveTextContent('must match')
  expect(sent.some((s) => s.key.startsWith('P'))).toBe(false)
  await user.click(screen.getByRole('button', { name: 'Save draft' }))
  expect(await screen.findByText('Draft saved')).toBeVisible()
  expect(body('PATCH vouchers/7/')).toMatchObject({ version: 3, post: false })
  await user.click(document.body) // shortcuts don't depend on the focus
  await user.keyboard('{Control>}s{/Control}')
  await waitFor(() => expect(sent.filter((s) => s.key === 'PATCH vouchers/7/')).toHaveLength(2))
  expect(sent.findLast((s) => s.key === 'PATCH vouchers/7/')?.body.version).toBe(4)
})

test('typing one side clears the other, and bad amounts are caught', async () => {
  const user = start('/vouchers/7', ['write', 'post'])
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
  const user = start('/vouchers/7', ['write'])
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
  const user = start('/vouchers/7', ['post'], {
    'GET vouchers/7/': [200, balanced], 'POST vouchers/7/post/': [409, { detail: 'Someone else changed this voucher.' }],
  })
  expect(await screen.findByLabelText('Note')).toHaveAttribute('readonly')
  expect(screen.queryByRole('button', { name: /Save|Add line|Remove|Delete/ })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Post voucher' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed')
  expect(body('POST vouchers/7/post/')).toEqual({ version: 3 })
})

test('someone who may write but not post has no post button or shortcut', async () => {
  const user = start('/vouchers/7', ['write'])
  await user.click(await screen.findByLabelText('Note'))
  await user.keyboard('{Control>}{Enter}{/Control}{F9}')
  expect(screen.queryByRole('button', { name: 'Post voucher' })).toBeNull()
  expect(sent.some((s) => s.key.startsWith('P'))).toBe(false)
})

test('a posted voucher is read-only and can be reversed', async () => {
  const user = start('/vouchers/7', ['write', 'delete', 'post'], {
    'GET vouchers/7/': [200, posted], 'POST vouchers/7/reverse/': [201, { ...posted, id: 9, number: 'PV-0002', reverses: 7 }],
    'GET vouchers/9/': [200, { ...posted, id: 9, number: 'PV-0002', reverses: 7, reverses_number: 'PV-0001' }],
  })
  await user.click(await screen.findByRole('button', { name: 'Reverse' }))
  expect(screen.queryByRole('button', { name: /Save draft|^Delete|Remove/ })).toBeNull()
  await user.clear(screen.getByLabelText('Date of the reversal'))
  await user.type(screen.getByLabelText('Date of the reversal'), '2026-04-01')
  await user.keyboard('{Enter}')
  expect(await screen.findByText('Reverses PV-0001')).toBeVisible()
  expect(body('POST vouchers/7/reverse/')).toEqual({ date: '2026-04-01' })
  expect(screen.queryByRole('button', { name: 'Reverse' })).toBeNull()
})

test('long vouchers are shown in pages of lines', async () => {
  const user = start('/vouchers/new', ['write'])
  await screen.findAllByLabelText('Account')
  for (let i = 0; i < 5; i++) await user.keyboard('{F4}')
  expect(screen.getByText('Lines 7–7 of 7')).toBeVisible()
  expect(screen.getAllByLabelText('Account')).toHaveLength(1)
  await waitFor(() => expect(screen.getByLabelText('Account')).toHaveFocus())
  await user.keyboard('{F8}')
  expect(screen.getAllByLabelText('Account')).toHaveLength(6)
  await waitFor(() => expect(screen.getAllByLabelText('Account')[5]).toHaveFocus())
})

test('the audit log names what changed', () => {
  expect(changes({ role: 1, role_name: 'Viewer', is_active: true, name: 'Bo' }, { role: 2, role_name: 'Admin', is_active: true, name: 'Bo' }))
    .toEqual([['role name', 'Viewer', 'Admin']])
  expect(changes(null, { lines: [{ account_code: '1120', debit: '0.00', credit: '5.00' }], note: '' }))
    .toEqual([['lines', '–', '1120 credit 5.00']])
})

const REPORT = {
  'GET auth/session/': [200, {
    authenticated: true, user: { name: 'Ada', email: 'a@x.test' }, role: 'X',
    organization: { name: 'Acme', base_currency: 'USD' }, permissions: { reports: ['read'], vouchers: ['read'] },
  }],
  'GET reports/trial-balance/': [200, { debit: '100.00', credit: '100.00', rows: [
    { account: 2, code: '5120', name: 'Rent', type: 'expense', debit: '100.00', credit: '0.00' },
    { account: 1, code: '1120', name: 'Bank', type: 'asset', debit: '0.00', credit: '100.00' },
  ] }],
  'GET reports/chart/': [200, ACCOUNTS.map((a) => ({ ...a, depth: 0 }))],
  'GET reports/general-ledger/': [200, { opening: '0.00', closing: '100.00', count: 1, rows: [
    { id: 1, voucher: 7, date: '2026-03-15', number: 'PV-0001', description: 'Rent', debit: '100.00', credit: '0.00', balance: '100.00' },
  ] }],
  'GET vouchers/7/': [200, posted],
} satisfies typeof replies

test('from the trial balance to a voucher and back, by keyboard', async () => {
  const user = start('/reports?as_of=2026-12-31', [], REPORT)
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
  const user = start('/reports?view=income&start=2026-01-01&end=2026-06-30', [], { ...REPORT,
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

const YEAR_END = {
  last: null, ends: ['2026-12-31', '2026-11-30'], end: '2026-12-31', accounts: [{ id: 5, label: '3120 Retained earnings' }],
  types: [{ id: 1, label: 'Journal' }], account: 5, type: 1, income: '500.00', expense: '120.00', profit: '380.00',
  drafts: 0, open_periods: 12,
}
const periods = (more: typeof replies, vouchers: Action[] = ['read', 'post']) => start('/periods', [], {
  'GET auth/session/': [200, { ...REPORT['GET auth/session/'][1] as object, permissions: { periods: ['read', 'post'], vouchers } }],
  'GET periods/': [200, { count: 1, results: [{ id: 1, name: 'December 2026', start: '2026-12-01', end: '2026-12-31', is_closed: false }] }],
  ...more,
})

test('closing the year sends the figures that were on screen', async () => {
  const user = periods({ 'GET periods/year-end/': [200, YEAR_END], 'POST periods/close-year/': [201, { voucher: 9, number: 'JV-0001' }] })
  await user.click(await screen.findByRole('button', { name: 'Close year' }))
  expect(await screen.findByText(/12 open periods close/)).toBeVisible()
  expect(screen.getByLabelText('Last day of the year')).toHaveFocus()
  await user.keyboard('{Control>}{Enter}{/Control}')
  expect(await screen.findByText('Year closed with JV-0001')).toBeVisible()
  expect(body('POST periods/close-year/')).toEqual({ end: '2026-12-31', account: '5', type: '1', profit: '380.00' })
})

test('drafts stop the closing, and undoing asks first', async () => {
  const user = periods({
    'GET periods/year-end/': [200, { ...YEAR_END, drafts: 2, last: { date: '2025-12-31', voucher: 4, number: 'JV-0009' } }],
    'POST periods/undo-close-year/': [201, { voucher: 10, number: 'JV-0010' }],
  })
  await user.click(await screen.findByRole('button', { name: 'Close year' }))
  expect(await screen.findByText(/drafts dated up to this day first \(2\)/)).toBeVisible()
  await user.keyboard('{Control>}{Enter}{/Control}')
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(screen.getByRole('button', { name: 'Keep it closed' })).toHaveFocus()
  expect(sent.some((s) => s.key.startsWith('POST'))).toBe(false)
  await user.click(screen.getByRole('button', { name: 'Undo closing' }))
  expect(await screen.findByText('Closing undone with JV-0010')).toBeVisible()
  expect(body('POST periods/undo-close-year/')).toEqual({ voucher: 4 })
})

test('closing the year needs the right to post vouchers', async () => {
  periods({}, ['read'])
  expect(await screen.findByText('December 2026')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Close year' })).toBeNull()
})

test('the ledger offers switched-off accounts, but no groups', async () => {
  const user = start('/reports?view=ledger', [], REPORT)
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
  const user = start('/reports', [], { ...REPORT, 'GET reports/trial-balance/pdf/': [400, { detail: 'Choose shorter dates.' }] })
  await screen.findByText('Rent')
  await user.click(screen.getByRole('button', { name: 'Download PDF' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose shorter dates.')
})

test('balances say which side they are on', () => {
  expect(['100.00', '-1234.50', '0.00'].map(balance)).toEqual(['100.00 Dr', '1,234.50 Cr', '0.00'])
})

test('axis values are round and always include zero', () => {
  expect(ticks(0, 53000)).toEqual([0, 20000, 40000, 60000])
  expect(ticks(-120, 500)).toEqual([-200, 0, 200, 400, 600])
  expect(ticks(700, 900)).toEqual([0, 250, 500, 750, 1000])
  expect(ticks(0, 0)).toEqual([0])
  expect(ticks(0, 0.03).at(-1)).toBeGreaterThanOrEqual(0.03)
})

const OVERVIEW = {
  start: '2025-04-01', income: '1200.00', expense: '1500.50', profit: '-300.50', assets: '9000.00',
  months: Array.from({ length: 12 }, (_, i) => ({
    month: `${i < 9 ? 2025 : 2026}-${String(((i + 3) % 12) + 1).padStart(2, '0')}-01`, income: '100.00', expense: '125.00',
  })),
  top_expenses: [{ account: 2, name: 'Rent', amount: '1500.50' }],
}

test('the overview leads to the reports behind it', async () => {
  const user = start('/', [], { ...REPORT, 'GET reports/overview/': [200, OVERVIEW],
    'GET reports/income-statement/': [200, { profit: '-25.00', sections: [] }] })
  expect(await screen.findByText('Net loss')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Rent 1,500.50' })).toHaveAttribute(
    'href', expect.stringContaining('view=ledger&account=2&start=2025-04-01'))
  const months = screen.getAllByRole('link', { name: /: income 100.00, expenses 125.00/ })
  expect(months).toHaveLength(12)
  months[11]!.focus()
  await user.keyboard('{ArrowLeft}')
  expect(months[10]).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(await screen.findByLabelText('From')).toHaveValue('2026-02-01')
  expect(screen.getByLabelText('To')).toHaveValue('2026-02-28')
})

test('Alt+0 opens the tenth screen', async () => {
  const all = { reports: ['read'], vouchers: ['read'], accounts: ['read'], voucher_types: ['read'], periods: ['read'], audit: ['read'], users: ['read'] }
  const user = start('/vouchers', [], { 'GET auth/session/': [200, { ...REPORT['GET auth/session/'][1] as object, permissions: all }] })
  await screen.findByRole('heading', { name: 'Vouchers' })
  await user.keyboard('{Alt>}0{/Alt}')
  expect(await screen.findByRole('heading', { name: 'Departments' })).toBeVisible()
})
