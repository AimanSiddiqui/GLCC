/** The voucher on screen as plain data, and everything that can happen to it. No React here. */
import { formatAmount, parseAmount, showAmount, toServer } from '../../shared/lib/money'
import type { Voucher } from './api'

export const LINES = 6 // on one page
export const COLUMNS = { account: 0, description: 1, debit: 2, credit: 3 }
export type Side = 'debit' | 'credit'
export type Line = { key: number; account: number | null; description: string; debit: string; credit: string }
export type Header = { type: number; date: string; note: string; reference: string }
export type Draft = {
  header: Header
  lines: Line[]
  /** Which lines are in view, from 0. */
  page: number
  /** The cell to move to. A new object each time, so the same cell can be asked for again. */
  focus: { row: number; column: number } | null
  nextKey: number
}
export type Change =
  | { type: 'header'; change: Partial<Header> }
  | { type: 'line'; row: number; change: Partial<Pick<Line, 'account' | 'description'>> }
  | { type: 'amount'; row: number; side: Side; text: string }
  | { type: 'tidy'; key: number; side: Side }
  | { type: 'add' }
  | { type: 'remove'; row: number }
  | { type: 'focus'; row: number; column: number }
  | { type: 'next'; row: number; column: number }
  | { type: 'page'; page: number }

/** What the user would lose by leaving. Moving about and empty lines don't count. */
export const isEdit = ({ type }: Change) =>
  type === 'header' || type === 'line' || type === 'amount' || type === 'remove'

const blank = (key: number): Line => ({ key, account: null, description: '', debit: '', credit: '' })
const isBlank = (l: Line) => !l.account && !l.description.trim() && !l.debit.trim() && !l.credit.trim()
const shown = (amount: string) => (Number(amount) ? showAmount(amount) : '')

export function startDraft(voucher: Voucher | undefined, header: Header): Draft {
  const saved = voucher?.lines.map((l, key): Line => ({
    key, account: l.account, description: l.description, debit: shown(l.debit), credit: shown(l.credit),
  })) ?? []
  const lines = saved.length ? saved : [blank(0), blank(1)]
  return {
    header, lines, page: 0, nextKey: lines.length,
    // A new voucher is ready to type into.
    focus: voucher ? null : { row: 0, column: COLUMNS.account },
  }
}

const moveTo = (draft: Draft, row: number, column: number): Draft => {
  const at = Math.max(0, Math.min(draft.lines.length - 1, row))
  return { ...draft, page: Math.floor(at / LINES), focus: { row: at, column } }
}
const editLine = (draft: Draft, match: (l: Line, row: number) => boolean, edit: (l: Line) => Partial<Line>): Draft =>
  ({ ...draft, lines: draft.lines.map((l, row) => (match(l, row) ? { ...l, ...edit(l) } : l)) })

export function changeDraft(draft: Draft, change: Change): Draft {
  switch (change.type) {
    case 'header':
      return { ...draft, header: { ...draft.header, ...change.change } }
    case 'line':
      return editLine(draft, (_, row) => row === change.row, () => change.change)
    case 'amount': {
      // A line is one or the other, so typing one side clears its opposite.
      const other = change.side === 'debit' ? 'credit' : 'debit'
      return editLine(draft, (_, row) => row === change.row,
        () => ({ [change.side]: change.text, ...(change.text && { [other]: '' }) }))
    }
    case 'tidy':
      return editLine(draft, (l) => l.key === change.key, (l) => {
        const cents = parseAmount(l[change.side])
        return cents === null ? {} : { [change.side]: cents ? formatAmount(cents) : '' }
      })
    case 'add': {
      const lines = [...draft.lines, blank(draft.nextKey)]
      return moveTo({ ...draft, lines, nextKey: draft.nextKey + 1 }, lines.length - 1, COLUMNS.account)
    }
    case 'remove': {
      const left = draft.lines.filter((_, row) => row !== change.row)
      const lines = left.length ? left : [blank(draft.nextKey)]
      return moveTo({ ...draft, lines, nextKey: draft.nextKey + 1 }, change.row, COLUMNS.account)
    }
    case 'focus':
      return moveTo(draft, change.row, change.column)
    case 'next':
      if (change.column < COLUMNS.credit) return moveTo(draft, change.row, change.column + 1)
      return change.row < draft.lines.length - 1
        ? moveTo(draft, change.row + 1, COLUMNS.account) : changeDraft(draft, { type: 'add' })
    case 'page':
      return { ...draft, page: Math.max(0, Math.min(pagesOf(draft) - 1, change.page)) }
  }
}

export const pagesOf = (draft: Draft) => Math.ceil(draft.lines.length / LINES)

const total = (lines: Line[], side: Side) =>
  lines.reduce((sum, l) => sum + (parseAmount(l[side]) ?? 0n), 0n)
export function totalsOf({ lines }: Draft) {
  const debit = total(lines, 'debit'), credit = total(lines, 'credit')
  return { debit, credit, difference: debit > credit ? debit - credit : credit - debit }
}

/** What would stop the voucher from being saved or posted. The server checks all of this again. */
export function problemWith(draft: Draft, posting: boolean): string {
  const used = draft.lines.map((l, i) => [l, i + 1] as const).filter(([l]) => !isBlank(l))
  for (const [l, n] of used)
    if (parseAmount(l.debit) === null || parseAmount(l.credit) === null)
      return `Line ${n} has an amount that isn't valid.`
  if (!draft.header.date) return 'Choose a date.'
  if (!draft.header.type) return 'Add a voucher type first.'
  if (!posting) return ''
  for (const [l, n] of used) {
    if (!l.account) return `Line ${n} has no account.`
    if (!parseAmount(l.debit) && !parseAmount(l.credit)) return `Line ${n} has no amount.`
  }
  if (used.length < 2) return 'A voucher needs at least two lines.'
  return totalsOf(draft).difference ? 'Debits and credits must match before posting.' : ''
}

/** What the server gets. Call it only once `problemWith` has nothing to say. */
export const toBody = ({ header, lines }: Draft) => ({
  ...header,
  lines: lines.filter((l) => !isBlank(l)).map((l) => ({
    account: l.account, description: l.description,
    debit: toServer(parseAmount(l.debit)!), credit: toServer(parseAmount(l.credit)!),
  })),
})
