import { screen } from '@testing-library/react'
import { ticks } from './ticks'
import { start } from '../../test/app'

const OVERVIEW = {
  start: '2025-04-01', income: '1200.00', expense: '1500.50', profit: '-300.50', assets: '9000.00',
  months: Array.from({ length: 12 }, (_, i) => ({
    month: `${i < 9 ? 2025 : 2026}-${String(((i + 3) % 12) + 1).padStart(2, '0')}-01`, income: '100.00', expense: '125.00',
  })),
  top_expenses: [{ account: 2, name: 'Rent', amount: '1500.50' }],
}

test('the overview leads to the reports behind it', async () => {
  const user = start('/', { reports: ['read'] }, { 'GET reports/overview/': [200, OVERVIEW],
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

test('axis values are round and always include zero', () => {
  expect(ticks(0, 53000)).toEqual([0, 20000, 40000, 60000])
  expect(ticks(-120, 500)).toEqual([-200, 0, 200, 400, 600])
  expect(ticks(700, 900)).toEqual([0, 250, 500, 750, 1000])
  expect(ticks(0, 0)).toEqual([0])
  expect(ticks(0, 0.03).at(-1)).toBeGreaterThanOrEqual(0.03)
})
