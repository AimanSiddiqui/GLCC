import type { ReactNode } from 'react'

/** A short status. `on` is the normal, active state. */
export const Pill = ({ on, children }: { on: boolean; children: ReactNode }) => (
  <span className={on ? 'pill on' : 'pill'}>{children}</span>
)
