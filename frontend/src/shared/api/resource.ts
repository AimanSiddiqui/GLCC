import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import { api } from './http'

export type Page<T> = { count: number; results: T[] }
export type Row = { id: number }

const MOST = 200 // rows in one answer of the server

async function everything<T>(path: string): Promise<T[]> {
  const rows: T[] = []
  for (let page = 1; ; page++) {
    const next = await api<Page<T>>(`${path}/?page=${page}&page_size=${MOST}`)
    rows.push(...next.results)
    if (!next.results.length || rows.length >= next.count) return rows
  }
}

/**
 * The requests of one kind of record, with the cache keys that belong to them. A feature
 * makes one of these and never writes a path or a key by hand. Everything about a record
 * sits under its path: [path, 'page' | 'all' | 'one', ...].
 */
export function resource<T extends Row>(path: string) {
  return {
    page: (query: Record<string, string | number>) => queryOptions({
      queryKey: [path, 'page', query],
      queryFn: () => api<Page<T>>(
        `${path}/?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))}`),
      placeholderData: keepPreviousData,
    }),
    all: () => queryOptions({ queryKey: [path, 'all'], queryFn: () => everything<T>(path) }),
    one: (id: number | string) => queryOptions({
      queryKey: [path, 'one', String(id)], queryFn: () => api<T>(`${path}/${id}/`),
    }),
    /** Without an id it adds a record. */
    save: (id: number | undefined, body: unknown) =>
      id === undefined ? api<T>(`${path}/`, 'POST', body) : api<T>(`${path}/${id}/`, 'PATCH', body),
    remove: (id: number) => api<null>(`${path}/${id}/`, 'DELETE'),
    act: <R = T,>(id: number, action: string, body?: unknown) =>
      api<R>(`${path}/${id}/${action}/`, 'POST', body),
    /** Fills an empty list with the usual records. */
    addStarter: () => api<{ created: number }>(`${path}/starter/`, 'POST'),
  }
}
export type Resource<T extends Row> = ReturnType<typeof resource<T>>
