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
export type VoucherLine = {
  account: number | null
  account_code: string | null
  account_name: string | null
  description: string
  debit: string
  credit: string
}
export type Voucher = {
  id: number
  type: number
  type_name: string
  number: string | null
  date: string
  reference: string
  note: string
  status: 'draft' | 'posted' | 'reversed'
  version: number
  amount: string
  lines: VoucherLine[]
  reverses: number | null
  reverses_number: string | null
  reversed_by_number: string | null
  is_closing?: boolean
  created_by: string
  posted_by: string | null
}
export type Period = { id: number; name: string; start: string; end: string; is_closed: boolean }
export type AuditEntry = {
  id: number
  created_at: string
  user: string
  action: string
  record_type: string
  record_label: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}
export type TrialBalance = {
  rows: { account: number; code: string; name: string; type: AccountType; debit: string; credit: string }[]
  debit: string
  credit: string
}
export type LedgerReport = {
  opening: string
  closing: string
  count: number
  rows: {
    id: number; voucher: number; date: string; number: string; description: string
    debit: string; credit: string; balance: string
  }[]
}
export type OverviewReport = {
  start: string
  months: { month: string; income: string; expense: string }[]
  income: string
  expense: string
  profit: string
  assets: string
  top_expenses: { account: number; name: string; amount: string }[]
}
export type Section = {
  type: AccountType
  total: string
  /** No id means a line that isn't an account, such as profit not closed yet. */
  rows: { id: number | null; code: string; name: string; depth: number; is_group: boolean; amount: string }[]
}
export type IncomeStatement = { sections: Section[]; profit: string }
export type BalanceSheet = { sections: Section[]; assets: string; funding: string }
export type YearEnd = {
  last: { date: string; voucher: number; number: string } | null
  ends: string[]
  end: string | null
  accounts: { id: number; label: string }[]
  types: { id: number; label: string }[]
  account: number | null
  type: number | null
  income: string
  expense: string
  profit: string
  drafts: number
  open_periods: number
}
export type Module = { module: string; label: string; actions: Action[] }
