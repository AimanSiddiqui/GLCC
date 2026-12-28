import { useEffect, useReducer, useRef } from 'react'
import { useBlocker } from 'react-router'
import { changeDraft, isEdit, startDraft, type Change, type Header } from './draft'
import type { Voucher } from './api'

/** Connects the draft to the page: moves the focus, and guards what isn't saved yet. */
export function useDraft(voucher: Voucher | undefined, header: Header) {
  const [draft, apply] = useReducer(changeDraft, null, () => startDraft(voucher, header))
  const root = useRef<HTMLDivElement>(null)
  // Not state: right after saving, the way out must be open before React draws again.
  const dirty = useRef(false)
  const dispatch = (change: Change) => {
    if (isEdit(change)) dirty.current = true
    apply(change)
  }

  const blocker = useBlocker(() => dirty.current)
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  // After React has drawn the cell, which may be on another page of lines.
  useEffect(() => {
    if (!draft.focus) return
    const { row, column } = draft.focus
    const cell = root.current?.querySelector<HTMLInputElement>(`[data-cell="${row}-${column}"] input`)
    cell?.focus()
    cell?.select()
  }, [draft.focus])

  return { draft, dispatch, root, blocker, markSaved: () => { dirty.current = false } }
}
