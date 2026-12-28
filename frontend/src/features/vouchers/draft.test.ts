import { changeDraft, isEdit, LINES, problemWith, startDraft, toBody, totalsOf, type Change, type Draft } from './draft'

const header = { type: 1, date: '2026-03-15', note: '', reference: '' }
const after = (...changes: Change[]): Draft => changes.reduce(changeDraft, startDraft(undefined, header))
const line = (row: number, account: number, side: 'debit' | 'credit', text: string): Change[] =>
  [{ type: 'line', row, change: { account } }, { type: 'amount', row, side, text }]

test('a line holds one side, and tidying never changes its value', () => {
  const draft = after({ type: 'amount', row: 0, side: 'debit', text: '5' }, { type: 'amount', row: 0, side: 'credit', text: '1500.5' })
  expect(draft.lines[0]).toMatchObject({ debit: '', credit: '1500.5' })
  const { key } = draft.lines[0]!
  expect(changeDraft(draft, { type: 'tidy', key, side: 'credit' }).lines[0]!.credit).toBe('1,500.50')
  const bad = changeDraft(draft, { type: 'amount', row: 0, side: 'credit', text: '5x' })
  expect(changeDraft(bad, { type: 'tidy', key, side: 'credit' }).lines[0]!.credit).toBe('5x')
})

test('Enter goes through the cells, then adds a line, and the page follows', () => {
  let draft = after()
  for (let i = 0; i < 4 * LINES; i++) draft = changeDraft(draft, { type: 'next', ...draft.focus! })
  expect(draft.lines).toHaveLength(LINES + 1)
  expect([draft.focus, draft.page]).toEqual([{ row: LINES, column: 0 }, 1])
  draft = changeDraft(draft, { type: 'remove', row: LINES })
  expect([draft.focus, draft.page]).toEqual([{ row: LINES - 1, column: 0 }, 0])
  expect(new Set(after({ type: 'remove', row: 0 }, { type: 'add' }, { type: 'add' }).lines.map((l) => l.key)).size).toBe(3)
})

test('at least one line always stays, and pages stop at the ends', () => {
  expect(after({ type: 'remove', row: 0 }, { type: 'remove', row: 0 }).lines).toHaveLength(1)
  expect(after({ type: 'page', page: 5 }).page).toBe(0)
  expect(after({ type: 'page', page: -1 }).page).toBe(0)
})

test('only real edits count as unsaved', () => {
  expect(isEdit({ type: 'add' }) || isEdit({ type: 'focus', row: 0, column: 0 })).toBe(false)
  expect(isEdit({ type: 'header', change: { note: 'x' } })).toBe(true)
})

test('a draft may be unfinished, but posting needs everything', () => {
  const half = after(...line(0, 1, 'debit', '10'))
  expect(problemWith(half, false)).toBe('')
  expect(problemWith(half, true)).toMatch(/two lines/)
  const uneven = [...line(0, 1, 'debit', '10'), ...line(1, 2, 'credit', '9.99')]
  expect(problemWith(after(...uneven), true)).toMatch(/must match/)
  expect(totalsOf(after(...uneven)).difference).toBe(1n)
  const full = after(...line(0, 1, 'debit', '10'), ...line(1, 2, 'credit', '10'), { type: 'add' })
  expect(problemWith(full, true)).toBe('')
  expect(toBody(full).lines).toEqual([
    { account: 1, description: '', debit: '10.00', credit: '0.00' },
    { account: 2, description: '', debit: '0.00', credit: '10.00' },
  ])
})
