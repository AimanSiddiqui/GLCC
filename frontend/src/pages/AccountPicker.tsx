import { useId, useState, type KeyboardEvent, type Ref } from 'react'
import type { Account } from '../api'

const SHOWN = 4

/** Type to search by code or name. Arrows choose, Enter picks, and the mouse works too. */
export function AccountPicker({ accounts, value, disabled, up, inactive = false, ref, onPick, onNext }: {
  accounts: Account[]
  value: number | null
  disabled: boolean
  /** Opens above the field, for the lower lines. */
  up: boolean
  /** Also offers accounts that are switched off: they still have history to report on. */
  inactive?: boolean
  ref: Ref<HTMLInputElement>
  onPick: (id: number | null) => void
  onNext: () => void
}) {
  const id = useId()
  const [text, setText] = useState<string | null>(null)
  const [at, setAt] = useState(0)
  const current = accounts.find((a) => a.id === value)
  const open = text !== null
  const q = (text ?? '').trim().toLowerCase()
  const hits = open
    ? accounts.filter((a) => a.is_postable && (inactive || a.is_active) && `${a.code} ${a.name}`.toLowerCase().includes(q))
        // A code typed from its start comes first. The sort keeps the rest in order.
        .toSorted((a, b) => Number(b.code.toLowerCase().startsWith(q)) - Number(a.code.toLowerCase().startsWith(q)))
    : []
  // Slides the short list along with the choice.
  const first = Math.max(0, Math.min(at - SHOWN + 1, hits.length - SHOWN))
  const close = () => { setText(null); setAt(0) }
  const pick = (account?: Account) => {
    if (!account) return
    onPick(account.id)
    close()
    onNext()
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (disabled) return
    if (!open) {
      if (e.key === 'F2') { e.preventDefault(); setText('') }
      return
    }
    if (e.key === 'ArrowDown') setAt(Math.min(hits.length - 1, at + 1))
    else if (e.key === 'ArrowUp') setAt(Math.max(0, at - 1))
    else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      if (q || !current) pick(hits[at])
      else { close(); onNext() }
    } else if (e.key === 'Escape') close()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <div className="picker" onKeyDown={onKeyDown}>
      <input ref={ref} role="combobox" aria-label="Account" aria-expanded={open} aria-controls={id}
        aria-activedescendant={open && hits[at] ? `${id}-${hits[at].id}` : undefined}
        autoComplete="off" placeholder={current ? `${current.code} ${current.name}` : 'Choose an account'}
        readOnly={disabled} value={text ?? (current ? `${current.code}  ${current.name}` : '')}
        onChange={(e) => {
          // The first key replaces the shown account, unless it only removes text.
          setText(e.target.value); setAt(0)
          if (!e.target.value) onPick(null)
        }}
        onFocus={(e) => e.target.select()}
        onClick={() => !disabled && !open && setText('')}
        onBlur={close} />
      {open && (
        <div id={id} role="listbox" aria-label="Accounts" className={up ? 'hits up' : 'hits'}>
          {hits.slice(first, first + SHOWN).map((a) => (
            <div key={a.id} id={`${id}-${a.id}`} role="option" aria-selected={a === hits[at]}
              onMouseDown={(e) => e.preventDefault()} onClick={() => pick(a)}>
              <span className="code">{a.code}</span>{a.name}
            </div>
          ))}
          {!hits.length && <p>No matching account</p>}
        </div>
      )}
    </div>
  )
}
