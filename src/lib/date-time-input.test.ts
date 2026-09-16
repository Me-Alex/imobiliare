import { describe, expect, it } from 'vitest'
import { formatLocalDateTimeInput, parseLocalDateTimeInput } from './date-time-input'

describe('local deadline fields', () => {
  it.each([[2026, 0, 15], [2026, 6, 15]])('round trips a local wall-clock time in season %j', (year, month, day) => {
    const instant = new Date(year, month, day, 17, 45)
    const input = `${year}-${String(month + 1).padStart(2, '0')}-${day}T17:45`
    expect(formatLocalDateTimeInput(instant.toISOString())).toBe(input)
    expect(parseLocalDateTimeInput(input)).toBe(instant.toISOString())
  })
  it('converts an explicit offset to the browser local timezone before editing', () => {
    const instant = '2026-07-15T17:45:00+03:00'
    expect(parseLocalDateTimeInput(formatLocalDateTimeInput(instant))).toBe('2026-07-15T14:45:00.000Z')
  })
  it('clears an optional deadline without inventing a date', () => {
    expect(parseLocalDateTimeInput('')).toBeNull()
    expect(formatLocalDateTimeInput(null)).toBe('')
  })
  it.each(['2026-02-30T12:00', '2026-13-01T12:00', '2026-01-15T24:00', '2026-01-15', '2026-01-15T12:00Z'])('rejects invalid local input %s', value => {
    expect(() => parseLocalDateTimeInput(value)).toThrow()
  })
  it('does not throw while displaying an invalid legacy deadline', () => {
    expect(formatLocalDateTimeInput('invalid')).toBe('')
  })
})
