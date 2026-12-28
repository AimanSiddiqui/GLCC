import { useId, useState, type FormEvent, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'

export function Field({ label, error, ...props }:
  { label: string; error?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} autoComplete="off" {...props} aria-invalid={!!error}
        aria-describedby={error ? id + 'e' : undefined} />
      {error && <span id={id + 'e'} className="error">{error}</span>}
    </div>
  )
}

export function Select({ label, error, children, ...props }:
  { label: string; error?: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} {...props} aria-invalid={!!error}
        aria-describedby={error ? id + 'e' : undefined}>{children}</select>
      {error && <span id={id + 'e'} className="error">{error}</span>}
    </div>
  )
}

/** Ctrl+Enter and Ctrl+S send it from any field. */
export function Form({ onSubmit, submit, children }: {
  onSubmit: () => void; submit: string; children: ReactNode
}) {
  const send = (e: FormEvent) => { e.preventDefault(); onSubmit() }
  return (
    <form onSubmit={send} noValidate aria-label={submit} onKeyDown={(e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.key.toLowerCase() === 's')) {
        e.preventDefault()
        onSubmit()
      }
    }}>{children}</form>
  )
}

/** Save, cancel and, where `onDelete` is given, a delete that asks once more before it acts. */
export function FormButtons({ canSave = true, busy, saveLabel, onDelete, onClose }: {
  canSave?: boolean; busy: boolean; saveLabel: string; onDelete?: () => void; onClose: () => void
}) {
  const [asking, setAsking] = useState(false)
  // The key stops React from turning Cancel and Save into Keep it and Delete in place.
  if (asking) return (
    <div key="asking" className="buttons">
      <span>Delete this for good?</span>
      <button type="button" autoFocus onClick={() => setAsking(false)}>Keep it</button>
      <button type="button" className="danger" disabled={busy} onClick={onDelete}>Delete</button>
    </div>
  )
  return (
    <div className="buttons">
      {onDelete && <button type="button" className="quiet" onClick={() => setAsking(true)}>Delete</button>}
      <button type="button" className="end" onClick={onClose}>{canSave ? 'Cancel' : 'Close'}</button>
      {canSave && <button type="submit" className="primary" disabled={busy}>{saveLabel}</button>}
    </div>
  )
}
