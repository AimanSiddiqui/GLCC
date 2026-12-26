import { QueryCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from './api'
import { SESSION } from './session'

/** A 401 or 403 means the session or the role changed, so look the session up again. */
export function createClient() {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (e, query) => {
        if (e instanceof ApiError && [401, 403].includes(e.status) && query.queryKey[0] !== SESSION[0])
          void client.invalidateQueries({ queryKey: SESSION })
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 10_000,
        retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
      },
    },
  })
  return client
}
