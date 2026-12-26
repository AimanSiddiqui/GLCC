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

export type Page<T> = { count: number; results: T[] }
export type Action = 'read' | 'write' | 'delete' | 'post'
export type Permissions = Record<string, Action[]>

export type Session =
  | { authenticated: false }
  | {
      authenticated: true
      user: { name: string; email: string }
      organization: { name: string; base_currency: string }
      role: string
      permissions: Permissions
    }

export type Member = {
  id: number
  email: string
  name: string
  role: number
  role_name: string
  department: number | null
  department_name: string | null
  is_active: boolean
  is_self: boolean
}
export type Role = {
  id: number
  name: string
  is_system: boolean
  permissions: Permissions
  member_count?: number
}
export type Department = { id: number; code: string; name: string; member_count?: number }
export type VoucherType = { id: number; code: string; name: string }
export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense'
export type Account = {
  id: number
  code: string
  name: string
  type: AccountType
  parent: number | null
  is_postable: boolean
  is_active: boolean
}
export type Module = { module: string; label: string; actions: Action[] }
