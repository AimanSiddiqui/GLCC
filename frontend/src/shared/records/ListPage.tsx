import { useQuery } from '@tanstack/react-query'
import type { ComponentType } from 'react'
import type { Resource, Row } from '../api/resource'
import { ListFrame, PAGE_SIZE } from './ListFrame'
import type { EditorProps, ListProps } from './types'
import { useListState } from './useListState'

/** A list that the server searches and pages. */
export function ListPage<T extends Row>({ resource, Editor, starter, filter, tools, ...props }: ListProps<T> & {
  resource: Resource<T>
  Editor?: ComponentType<EditorProps<T>>
  /** Offers to fill an empty list with the usual records. */
  starter?: string
  filter?: { name: string; label: string; options: Record<string, string> }
}) {
  const { q, page, chosen, change } = useListState(filter?.name)
  const query = useQuery(resource.page({
    q, page, page_size: PAGE_SIZE, ...(filter && { [filter.name]: chosen }),
  }))
  return (
    <ListFrame {...props} renderEditor={(p) => Editor && <Editor {...p} />}
      starter={starter ? { label: starter, add: resource.addStarter } : undefined}
      tools={<>{tools}{filter && (
        <select aria-label={filter.label} value={chosen} onChange={(e) => change({ chosen: e.target.value })}>
          {Object.entries(filter.options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      )}</>} rows={query.data?.results} count={query.data?.count ?? 0} page={page}
      onPage={(to) => change({ page: to })} q={q} onSearch={(text) => change({ q: text })} error={query.error} />
  )
}
