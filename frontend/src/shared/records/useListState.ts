import { useEffect, useState } from 'react'
import { useLocation, useNavigationType, useSearchParams } from 'react-router'

type ListState = { q: string; page: number; chosen: string }

/**
 * Search, page and filter of a list. The address has a copy, so Back and a reload return to
 * the same rows. Typing works on the state itself: the address follows too late for that.
 */
export function useListState(filter?: string) {
  const [params, setParams] = useSearchParams()
  const { key } = useLocation()
  const arrival = useNavigationType()
  const read = (): ListState => ({
    q: params.get('q') ?? '', page: Math.max(1, Math.trunc(Number(params.get('page'))) || 1),
    chosen: (filter && params.get(filter)) ?? '',
  })
  const [state, setState] = useState(read)

  // The menu link of the list that is already open starts it afresh.
  useEffect(() => { if (arrival === 'PUSH') setState(read()) }, [key])

  const change = (part: Partial<ListState>) => {
    const next = { ...state, page: 1, ...part }
    setState(next)
    setParams({
      ...(next.q && { q: next.q }), ...(filter && next.chosen && { [filter]: next.chosen }),
      ...(next.page > 1 && { page: String(next.page) }),
    }, { replace: true })
  }
  return { ...state, change }
}
