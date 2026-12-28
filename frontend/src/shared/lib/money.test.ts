import { formatAmount, parseAmount, toServer } from './money'

test('amounts are read and shown exactly', () => {
  expect(['1,234.5', '.05', '', '7', '0.1'].map(parseAmount)).toEqual([123450n, 5n, 0n, 700n, 10n])
  for (const bad of ['1.234', 'x', '-5', '.', '1e3', '12345678901234']) expect(parseAmount(bad)).toBeNull()
  expect(formatAmount(999999999999999n)).toBe('9,999,999,999,999.99')
  expect(formatAmount(5n)).toBe('0.05')
  expect(toServer(123450n)).toBe('1234.50')
})
