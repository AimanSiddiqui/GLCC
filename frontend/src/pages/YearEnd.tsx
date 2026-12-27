import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api, type YearEnd as Overview } from '../api'
import { showDate } from '../dates'
import { showSigned } from '../money'
import { Dialog, Form, Select, useSubmit } from '../ui'

/** Closes a year into equity, or undoes the latest closing. */
export function YearEnd({ onClose, onDone }: { onClose: () => void; onDone: (message: string) => void }) {
  const [chosen, setChosen] = useState<{ end?: string; account?: string; type?: string }>({})
  const [undoing, setUndoing] = useState(false)
  const { busy, error, fields, run } = useSubmit()
  const query = useQuery({
    queryKey: ['periods', 'year-end', chosen.end],
    queryFn: () => api<Overview>(`periods/year-end/${chosen.end ? `?end=${chosen.end}` : ''}`),
    // Old figures must never sit under a newly chosen date, but the form may stay in place.
    placeholderData: (old) => old, staleTime: 0,
  })
  const data = query.data
  const loading = query.isFetching
  const end = chosen.end ?? data?.end ?? ''
  const account = chosen.account ?? String(data?.account ?? '')
  const type = chosen.type ?? String(data?.type ?? '')
  const nothing = !!data && !Number(data.income) && !Number(data.expense)

  const close = () => !loading && !nothing && !data?.drafts && run(async () => {
    const made = await api<{ number: string }>('periods/close-year/', 'POST', {
      end, account: account || null, type: type || null, profit: data!.profit,
    })
    onDone(`Year closed with ${made.number}`)
  })
  const undo = () => run(async () => {
    const made = await api<{ number: string }>('periods/undo-close-year/', 'POST', { voucher: data!.last!.voucher })
    onDone(`Closing undone with ${made.number}`)
  })

  return (
    <Dialog title="Close the year" onClose={onClose}>
      {!data ? (
        <p className={query.error ? 'error' : 'hint'} role={query.error ? 'alert' : undefined}>
          {query.error?.message ?? 'Loading…'}
        </p>
      ) : undoing ? (
        <Form onSubmit={undo} submit="Undo the closing">
          <p>This reverses {data.last!.number} and unlocks everything up to {showDate(data.last!.date)}.
            The periods stay closed until you reopen them.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="buttons" key="undoing">
            <button type="button" className="end" autoFocus onClick={() => setUndoing(false)}>Keep it closed</button>
            <button type="submit" className="danger" disabled={busy}>Undo closing</button>
          </div>
        </Form>
      ) : (
        <Form onSubmit={close} submit="Close the year">
          {data.last && (
            <div className="switch">
              <span>Closed up to {showDate(data.last.date)} with {data.last.number}.</span>
              <button type="button" onClick={() => setUndoing(true)}>Undo</button>
            </div>
          )}
          {data.end ? <>
            <Select label="Last day of the year" autoFocus value={end} error={fields.end}
              onChange={(e) => setChosen((c) => ({ ...c, end: e.target.value }))}>
              {data.ends.map((d) => <option key={d} value={d}>{showDate(d)}</option>)}
            </Select>
            <div className="pair">
              <Select label="Profit goes to" value={account} error={fields.account && 'Choose an account.'}
                onChange={(e) => setChosen((c) => ({ ...c, account: e.target.value }))}>
                {!account && <option value="">Choose an account</option>}
                {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </Select>
              <Select label="Voucher type" value={type} error={fields.type && 'Choose a type.'}
                onChange={(e) => setChosen((c) => ({ ...c, type: e.target.value }))}>
                {!type && <option value="">Choose a type</option>}
                {data.types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </Select>
            </div>
            <dl className="sums" aria-busy={loading}>
              <div><dt>Income</dt><dd>{loading ? '…' : showSigned(data.income)}</dd></div>
              <div><dt>Expenses</dt><dd>{loading ? '…' : showSigned(data.expense)}</dd></div>
              <div><dt>{data.profit.startsWith('-') ? 'Loss' : 'Profit'}</dt>
                <dd>{loading ? '…' : showSigned(data.profit.replace('-', ''))}</dd></div>
            </dl>
            {!loading && (data.drafts ? (
              <p className="error">Post or delete the drafts dated up to this day first ({data.drafts}).</p>
            ) : nothing ? <p className="hint">There is no income or expense to close up to this day.</p> : (
              <p className="hint">Nothing up to this day can change afterwards
                {data.open_periods ? `, and ${data.open_periods} open ${data.open_periods === 1 ? 'period closes' : 'periods close'}` : ''}.</p>
            ))}
          </> : <p className="hint">{data.last ? 'Add the periods of the next year to close it.' : 'Add fiscal periods first.'}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="buttons" key="closing">
            <button type="button" className="end" onClick={onClose}>Cancel</button>
            {data.end && <button type="submit" className="primary"
              disabled={busy || loading || nothing || !!data.drafts}>Close year</button>}
          </div>
        </Form>
      )}
    </Dialog>
  )
}
