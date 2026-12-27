/** Amounts are whole cents in a BigInt, so sums are exact. */

/** Reads "1,234.5" as 123450 cents. Empty is 0, and null means it is not an amount. */
export function parseAmount(text: string): bigint | null {
  const clean = text.replace(/[,\s]/g, '')
  if (!clean) return 0n
  const match = /^(\d{0,13})(?:\.(\d{0,2}))?$/.exec(clean)
  if (!match || clean === '.') return null
  return BigInt(match[1] || '0') * 100n + BigInt((match[2] ?? '').padEnd(2, '0'))
}

export function formatAmount(cents: bigint): string {
  const text = cents.toString().padStart(3, '0')
  return text.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ',') + '.' + text.slice(-2)
}

/** An amount as the server sends it, "1234.50", in the form people read. */
export const showAmount = (text: string) => formatAmount(parseAmount(text) ?? 0n)
/** The same for figures that can be negative, such as a loss. */
export const showSigned = (text: string) => (text.startsWith('-') ? '−' : '') + showAmount(text.replace('-', ''))
export const toServer = (cents: bigint) => formatAmount(cents).replaceAll(',', '')
