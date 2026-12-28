import type { KeyboardEvent } from 'react'
import type { Action, Permissions } from '../../shared/session'

export type Module = { module: string; label: string; actions: Action[] }
const ACTIONS: Action[] = ['read', 'write', 'delete', 'post']
const LABEL = { read: 'Read', write: 'Write', delete: 'Delete', post: 'Post' }

/** Read is the base of every module: other actions add it, removing it clears them. */
export function toggle(all: Permissions, module: string, action: Action): Permissions {
  const now = all[module] ?? []
  const next = now.includes(action)
    ? action === 'read' ? [] : now.filter((a) => a !== action)
    : [...new Set<Action>(['read', ...now, action])]
  return { ...all, [module]: next }
}

const STEP: Record<string, [number, number]> = {
  ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
}
function moveInGrid(e: KeyboardEvent<HTMLTableElement>) {
  const step = STEP[e.key]
  const at = (e.target as HTMLElement).dataset?.at?.split('-').map(Number)
  if (!step || !at) return
  e.preventDefault()
  let [row, column] = at as [number, number]
  // Skip the gaps where a module has no such action.
  for (let i = 0; i < 10; i++) {
    row += step[0]; column += step[1]
    const box = e.currentTarget.querySelector<HTMLElement>(`[data-at="${row}-${column}"]`)
    if (box) return box.focus()
  }
}

/** What a role may do in each module. The arrow keys move between the boxes. */
export function AccessGrid({ modules, value, disabled, onChange }: {
  modules: Module[]; value: Permissions; disabled: boolean; onChange: (value: Permissions) => void
}) {
  return (
    <table className="matrix" onKeyDown={moveInGrid}>
      <thead><tr><th scope="col">Access to</th>
        {ACTIONS.map((a) => <th key={a} scope="col">{LABEL[a]}</th>)}</tr></thead>
      <tbody>{modules.map((m, row) => (
        <tr key={m.module}><th scope="row">{m.label}</th>
          {ACTIONS.map((a, column) => (
            <td key={a}>{m.actions.includes(a) && (
              <label><input type="checkbox" data-at={`${row}-${column}`} disabled={disabled}
                aria-label={`${LABEL[a]} ${m.label}`} checked={value[m.module]?.includes(a) ?? false}
                onChange={() => onChange(toggle(value, m.module, a))} /></label>
            )}</td>
          ))}
        </tr>
      ))}</tbody>
    </table>
  )
}
