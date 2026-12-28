import type { ReactNode } from 'react'

export type EditorProps<T> = {
  item: T | null
  onClose: () => void
  /** Closes the form and shows the message. */
  onDone: (message: string, removed?: boolean) => void
}
export type Column<T> = { title: string; width: string; end?: boolean; cell: (row: T) => ReactNode }
export type ListProps<T> = {
  title: string
  /** Left out where records can't be added by hand. */
  noun?: string
  /** The module whose access decides what the user may do here. */
  module: string
  columns: Column<T>[]
  name: (row: T) => string
  /** Takes over from the form, for records with a page of their own. Null means new. */
  onOpen?: (row: T | null) => void
  tools?: ReactNode
}
