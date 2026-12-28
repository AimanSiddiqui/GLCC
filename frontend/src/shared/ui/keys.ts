import { useEffect } from 'react'

export const dialogIsOpen = () => !!document.querySelector('dialog[open]')

/** Listens on the window, so the keys work wherever the focus is. */
export function useWindowKeys(onKeyDown: (e: KeyboardEvent) => void) {
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })
}

/** Moves the focus along the elements that match, and stops at both ends. False if it was at the start. */
export function moveFocus(box: Element | null, selector: string, step: 1 | -1): boolean {
  const all = [...(box?.querySelectorAll<HTMLElement>(selector) ?? [])]
  const at = all.indexOf(document.activeElement as HTMLElement)
  if (step < 0 && at <= 0) return false
  all[Math.min(all.length - 1, at + step)]?.focus()
  return true
}
