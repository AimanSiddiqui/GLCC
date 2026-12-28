export type FieldErrors = Record<string, string>

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields: FieldErrors = {},
  ) {
    super(message)
  }
}

const cookie = (name: string) =>
  document.cookie
    .split('; ')
    .find((c) => c.startsWith(name + '='))
    ?.slice(name.length + 1) ?? ''

const text = (v: unknown): string => (Array.isArray(v) ? v.map(text).join(' ') : String(v))

function toError(status: number, body: unknown): ApiError {
  if (status < 500 && body && typeof body === 'object') {
    const { detail, non_field_errors, ...rest } = body as Record<string, unknown>
    const fields = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, text(v)]))
    const main = detail ?? non_field_errors
    return new ApiError(status, main ? text(main) : 'Check the highlighted fields.', fields)
  }
  return new ApiError(status, 'Something went wrong on the server. Please try again.')
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch('/api/' + path, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(method !== 'GET' && { 'X-CSRFToken': cookie('csrftoken') }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.")
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) throw toError(response.status, data)
  return data as T
}

/** Fetches a file first, so a refusal shows up as a message and not as a broken file. */
export async function download(path: string): Promise<void> {
  let response: Response
  try {
    response = await fetch('/api/' + path, { method: 'GET', credentials: 'same-origin' })
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.")
  }
  if (!response.ok) throw toError(response.status, await response.json().catch(() => null))
  const name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1]
  const link = document.createElement('a')
  link.href = URL.createObjectURL(await response.blob())
  link.download = name ?? 'report.pdf'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
