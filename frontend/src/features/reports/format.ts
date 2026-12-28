import { showAmount } from '../../shared/lib/money'

/** Empty for zero, which keeps two columns of debits and credits easy to read. */
export const amount = (text: string) => (Number(text) ? showAmount(text) : '')
/** Balances are debit minus credit, so a minus sign means a credit balance. */
export const balance = (text: string) =>
  Number(text) ? `${showAmount(text.replace('-', ''))} ${text.startsWith('-') ? 'Cr' : 'Dr'}` : '0.00'
export const yearStart = (date: string) => `${date.slice(0, 4)}-01-01`
