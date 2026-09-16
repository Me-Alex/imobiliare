import { expect, it } from 'vitest'
import { formatTransactionMoney } from './presentation'

it.each([
  [145000.5, 'EUR', '145.000,5'],
  ['145000.01', 'EUR', '145.000,01'],
  ['145000.125', 'KWD', '145.000,125'],
  [0.0001, 'EUR', '0,0001'],
] as const)('preserves the fractional amount %s in %s', (amount, currency, expected) => {
  expect(formatTransactionMoney(amount, currency)).toContain(expected)
})

it('does not invent decimal units for an integer amount', () => {
  expect(formatTransactionMoney(145000)).toContain('145.000')
  expect(formatTransactionMoney(145000)).not.toContain(',')
})

it('retains the amount when a legacy currency code is invalid', () => {
  expect(formatTransactionMoney('145000.125', 'UNKNOWN')).toBe('145.000,125 UNKNOWN')
})

it('shows an unavailable value instead of a misleading amount for invalid data', () => {
  expect(formatTransactionMoney('invalid')).toBe('Sumă indisponibilă')
})
