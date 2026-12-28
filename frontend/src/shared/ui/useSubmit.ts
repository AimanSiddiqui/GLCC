import { useMutation } from '@tanstack/react-query'
import { useRef } from 'react'
import { ApiError, type FieldErrors } from '../api/http'

type Job = { request: () => Promise<unknown>; done?: (result: never) => void }
const NO_FIELDS: FieldErrors = {}

/**
 * Sends one change at a time and holds its errors for the form. Afterwards everything on
 * screen is refreshed (see app/client.ts), so no caller has to know what its change affects.
 * `refresh: false` is for requests that change no records.
 */
export function useSubmit({ refresh = true } = {}) {
  // Blocks a second press before React has drawn the button as busy.
  const running = useRef(false)
  const mutation = useMutation({
    mutationFn: ({ request }: Job) => request(),
    onSuccess: (result, { done }) => done?.(result as never),
    onSettled: () => { running.current = false },
    meta: { refresh },
  })
  const run = <T,>(request: () => Promise<T>, done?: (result: T) => void) => {
    if (running.current) return
    running.current = true
    mutation.mutate({ request, done })
  }
  const { error } = mutation
  return {
    run,
    busy: mutation.isPending,
    error: !error ? '' : error instanceof ApiError ? error.message : 'Something went wrong. Please try again.',
    fields: error instanceof ApiError ? error.fields : NO_FIELDS,
  }
}
