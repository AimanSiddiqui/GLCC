import { screen } from '@testing-library/react'
import type { Action } from '../../shared/session'
import { bodyOf, list, sent, start } from '../../test/app'

const YEAR_END = {
  last: null, ends: ['2026-12-31', '2026-11-30'], end: '2026-12-31', accounts: [{ id: 5, label: '3120 Retained earnings' }],
  types: [{ id: 1, label: 'Journal' }], account: 5, type: 1, income: '500.00', expense: '120.00', profit: '380.00',
  drafts: 0, open_periods: 12,
}
const open = (more: Parameters<typeof start>[2], vouchers: Action[] = ['read', 'post']) =>
  start('/periods', { periods: ['read', 'post'], vouchers }, {
    'GET periods/': [200, list([{ id: 1, name: 'December 2026', start: '2026-12-01', end: '2026-12-31', is_closed: false }])],
    ...more,
  })

test('closing the year sends the figures that were on screen', async () => {
  const user = open({ 'GET periods/year-end/': [200, YEAR_END], 'POST periods/close-year/': [201, { voucher: 9, number: 'JV-0001' }] })
  await user.click(await screen.findByRole('button', { name: 'Close year' }))
  expect(await screen.findByText(/12 open periods close/)).toBeVisible()
  expect(screen.getByLabelText('Last day of the year')).toHaveFocus()
  await user.keyboard('{Control>}{Enter}{/Control}')
  expect(await screen.findByText('Year closed with JV-0001')).toBeVisible()
  expect(bodyOf('POST periods/close-year/')).toEqual({ end: '2026-12-31', account: '5', type: '1', profit: '380.00' })
})

test('drafts stop the closing, and undoing asks first', async () => {
  const user = open({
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
  expect(bodyOf('POST periods/undo-close-year/')).toEqual({ voucher: 4 })
})

test('closing the year needs the right to post vouchers', async () => {
  open({}, ['read'])
  expect(await screen.findByText('December 2026')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Close year' })).toBeNull()
})
