import { parseAmount } from '../../shared/lib/money'
import { Icon } from '../../shared/ui'
import { AccountPicker, type Account } from '../accounts'
import { COLUMNS, LINES, type Change, type Draft, type Line, type Side } from './draft'

/** One page of the lines. `data-cell` holds the row and column that the keys work with. */
export function LinesTable({ draft, accounts, edit, dispatch }: {
  draft: Draft; accounts: Account[]; edit: boolean; dispatch: (change: Change) => void
}) {
  const from = draft.page * LINES

  const amount = (line: Line, row: number, side: Side) => (
    <td data-cell={`${row}-${COLUMNS[side]}`}>
      <input aria-label={side === 'debit' ? 'Debit' : 'Credit'} className="amount" inputMode="decimal"
        autoComplete="off" placeholder={edit ? '0.00' : ''} value={line[side]} readOnly={!edit}
        aria-invalid={parseAmount(line[side]) === null}
        onChange={(e) => dispatch({ type: 'amount', row, side, text: e.target.value })}
        onBlur={() => edit && line[side] && dispatch({ type: 'tidy', key: line.key, side })} />
    </td>
  )

  return (
    <div className="lines"><table>
      <thead><tr>
        <th scope="col" style={{ width: '30%' }}>Account</th><th scope="col" style={{ width: '31%' }}>Description</th>
        <th scope="col" style={{ width: '17%' }}>Debit</th><th scope="col" style={{ width: '17%' }}>Credit</th>
        <th style={{ width: 52 }} />
      </tr></thead>
      <tbody>{draft.lines.slice(from, from + LINES).map((line, i) => {
        const row = from + i
        return (
          <tr key={line.key}>
            <td data-cell={`${row}-${COLUMNS.account}`}>
              <AccountPicker accounts={accounts} value={line.account} disabled={!edit} up={i > 2}
                onPick={(account) => dispatch({ type: 'line', row, change: { account } })}
                onNext={() => dispatch({ type: 'focus', row, column: COLUMNS.description })} />
            </td>
            <td data-cell={`${row}-${COLUMNS.description}`}>
              <input aria-label="Description" maxLength={255} autoComplete="off"
                placeholder={edit ? 'Description' : ''} value={line.description} readOnly={!edit}
                onChange={(e) => dispatch({ type: 'line', row, change: { description: e.target.value } })} />
            </td>
            {amount(line, row, 'debit')}
            {amount(line, row, 'credit')}
            <td>{edit && (
              <button type="button" className="remove" aria-label={`Remove line ${row + 1}`}
                onClick={() => dispatch({ type: 'remove', row })}><Icon name="close" /></button>
            )}</td>
          </tr>
        )
      })}</tbody>
    </table></div>
  )
}
