/** Round axis values that enclose the data and zero, about `steps` of them. */
export function ticks(min: number, max: number, steps = 4): number[] {
  const low = Math.min(0, min), high = Math.max(0, max)
  if (low === high) return [0]
  const rough = (high - low) / steps
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough * 0.999)!
  const first = Math.floor(low / step), last = Math.ceil(high / step)
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step)
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
export const showTick = (n: number) => compact.format(n)
