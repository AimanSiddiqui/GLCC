import type { ReactNode } from 'react'
import { Icon } from './Icon'

/** Previous and next around the position. Pages count from 1. */
export const PageButtons = ({ page, pages, what = 'page', onPage, children }: {
  page: number; pages: number; what?: string; onPage: (page: number) => void; children?: ReactNode
}) => <>
  <button type="button" aria-label={`Previous ${what}`} disabled={page <= 1} onClick={() => onPage(page - 1)}>
    <Icon name="left" />
  </button>
  <span>{children ?? `Page ${page} of ${pages}`}</span>
  <button type="button" aria-label={`Next ${what}`} disabled={page >= pages} onClick={() => onPage(page + 1)}>
    <Icon name="right" />
  </button>
</>
