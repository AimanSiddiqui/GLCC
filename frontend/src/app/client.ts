import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from '../shared/api/http'
import { sessionQuery } from '../shared/session'

/** How data from the server is kept, in one place. Screens only say what they need. */
export function createClient() {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      // A 401 or 403 means the session or the role changed, so look the session up again.
      onError: (e, query) => {
        if (e instanceof ApiError && [401, 403].includes(e.status) && query.queryKey[0] !== sessionQuery.queryKey[0])
          void client.invalidateQueries(sessionQuery)
      },
    }),
    mutationCache: new MutationCache({
      onError: (e) => { if (!(e instanceof ApiError)) console.error(e) },
      // In a ledger almost everything hangs together: a voucher changes the reports, a name
      // shows up everywhere. So a change makes all data stale. Only what is on screen loads
      // again now, the rest when it is next opened.
      onSettled: (_result, error, _variables, _context, mutation) =>
        error || mutation.meta?.refresh === false ? undefined : client.invalidateQueries(),
    }),
    defaultOptions: {
      queries: {
        staleTime: 10_000,
        retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
      },
      // Fail and say so, rather than wait and save something later that nobody expects.
      mutations: { networkMode: 'always' },
    },
  })
  return client
}
