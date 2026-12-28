import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { showDate, today } from '../../shared/lib/dates'
import { Dialog, Field, Form, FormButtons, useSubmit, useToast } from '../../shared/ui'
import { vouchers, type Voucher } from './api'

/** A question with a safe answer first. */
export function Confirm({ title, children, safe, danger, busy, onSafe, onDanger }: {
  title: string; children: ReactNode; safe: string; danger: string; busy?: boolean
  onSafe: () => void; onDanger: () => void
}) {
  return (
    <Dialog title={title} onClose={onSafe}>
      {children}
      <div className="buttons">
        <button type="button" className="end" onClick={onSafe}>{safe}</button>
        <button type="button" className="danger" disabled={busy} onClick={onDanger}>{danger}</button>
      </div>
    </Dialog>
  )
}

export function Reverse({ voucher, onClose }: { voucher: Voucher; onClose: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [date, setDate] = useState(voucher.date > today() ? voucher.date : today())
  const { busy, error, fields, run } = useSubmit()
  const reverse = () => run(() => vouchers.reverse(voucher.id, date || null), (made) => {
    toast(`${voucher.number} reversed by ${made.number}`)
    onClose()
    navigate(`/vouchers/${made.id}`)
  })
  return (
    <Dialog title={`Reverse ${voucher.number}`} onClose={onClose}>
      <Form onSubmit={reverse} submit="Reverse voucher">
        <p>This posts a new voucher with debits and credits swapped. {voucher.number}, dated {showDate(voucher.date)}, stays in the books.</p>
        <Field label="Date of the reversal" type="date" autoFocus value={date} error={fields.date}
          onChange={(e) => setDate(e.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <FormButtons busy={busy} saveLabel="Reverse" onClose={onClose} />
      </Form>
    </Dialog>
  )
}
