import { showSigned } from '../../../shared/lib/money'
import type { AccountType } from '../../accounts'
import type { Go, Row, Sheet } from '../report'

export type Section = {
  type: AccountType
  total: string
  /** No id means a line that isn't an account, such as profit not closed yet. */
  rows: { id: number | null; code: string; name: string; depth: number; is_group: boolean; amount: string }[]
}
const TITLES: Record<AccountType, string> = {
  asset: 'Assets', liability: 'Liabilities', equity: 'Equity', income: 'Income', expense: 'Expenses',
}

/** Sections with their totals. An account opens its ledger for the dates given. */
export function statement(sections: Section[] | undefined, start: string, end: string, go: Go): Sheet {
  const rows = sections?.filter((s) => s.rows.length).flatMap((s): Row[] => [
    { key: s.type, label: '', strong: true, cells: [TITLES[s.type], '', showSigned(s.total)] },
    ...s.rows.map(({ id, ...r }) => ({
      key: id ?? 'unclosed', label: `Open the ledger of ${r.name}`,
      cells: [<span style={{ paddingLeft: r.depth * 20 }}>{r.name}</span>, r.code, showSigned(r.amount)],
      open: id && !r.is_group ? () => go({ view: 'ledger', account: id, start, end }, true) : undefined,
    })),
  ])
  return {
    heads: [{ title: 'Account', width: '60%' }, { title: 'Code', width: '15%' }, { title: 'Amount', width: '25%', end: true }],
    rows, empty: 'Nothing was posted for these dates.',
  }
}
