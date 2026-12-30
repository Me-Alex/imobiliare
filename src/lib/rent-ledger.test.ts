import { describe, expect, it } from 'vitest'
import {
  buildRentDueIcs,
  buildRentLedgerCsv,
  filterRentLedgerYear,
  isRentLedgerMissingError,
  normalizeRentLedgerRow,
  rentDueList,
  rentLedgerYears,
  rentOutstanding,
  rentReminderText,
  rentStatus,
  summarizeRentLedger,
  validateRentLedgerDraft,
  type RentLedgerEntry,
  type RentLedgerRow,
} from './rent-ledger'

const TODAY = '2026-12-30'

function entry(overrides: Partial<RentLedgerEntry> = {}): RentLedgerEntry {
  return {
    id: 'e1',
    propertyId: null,
    propertyLabel: 'Apartament Floreasca',
    tenantLabel: null,
    kind: 'rent',
    amount: 600,
    currency: 'EUR',
    entryDate: '2027-01-05',
    periodMonth: '2027-01',
    receivedAmount: null,
    receivedDate: null,
    note: null,
    createdAt: '2026-12-30T00:00:00Z',
    updatedAt: '2026-12-30T00:00:00Z',
    ...overrides,
  }
}

function row(overrides: Partial<RentLedgerRow> = {}): RentLedgerRow {
  return {
    id: 'e1',
    property_id: null,
    property_label: 'Apartament Floreasca',
    tenant_label: null,
    kind: 'rent',
    amount: '600.00',
    currency: 'EUR',
    entry_date: '2027-01-05',
    period_month: '2027-01',
    received_amount: null,
    received_date: null,
    note: null,
    created_at: '2026-12-30T00:00:00Z',
    updated_at: '2026-12-30T00:00:00Z',
    ...overrides,
  }
}

describe('normalizeRentLedgerRow', () => {
  it('parses numeric strings and trims labels', () => {
    const parsed = normalizeRentLedgerRow(row({ property_label: '  Casa  ', received_amount: '250.50' }))
    expect(parsed?.propertyLabel).toBe('Casa')
    expect(parsed?.amount).toBe(600)
    expect(parsed?.receivedAmount).toBe(250.5)
  })

  it('drops invalid kind/currency/amount/date instead of repairing', () => {
    expect(normalizeRentLedgerRow(row({ kind: 'payment' }))).toBeNull()
    expect(normalizeRentLedgerRow(row({ currency: 'USD' }))).toBeNull()
    expect(normalizeRentLedgerRow(row({ amount: 0 }))).toBeNull()
    expect(normalizeRentLedgerRow(row({ amount: -5 }))).toBeNull()
    expect(normalizeRentLedgerRow(row({ entry_date: '2027-02-30' }))).toBeNull()
    expect(normalizeRentLedgerRow(row({ property_label: ' ' }))).toBeNull()
  })

  it('clears rent-only fields on other kinds and bad period months', () => {
    const expense = normalizeRentLedgerRow(row({
      kind: 'expense', received_amount: 10, received_date: '2027-01-06', period_month: '2027-13',
    }))
    expect(expense?.receivedAmount).toBeNull()
    expect(expense?.receivedDate).toBeNull()
    expect(expense?.periodMonth).toBeNull()
    expect(normalizeRentLedgerRow(row({ period_month: 'ianuarie' }))?.periodMonth).toBeNull()
  })
})

describe('validateRentLedgerDraft', () => {
  const draft = {
    propertyId: null, propertyLabel: 'Apartament', tenantLabel: '', kind: 'rent' as const,
    amount: 600, currency: 'EUR' as const, entryDate: '2027-01-05', periodMonth: '2027-01',
    receivedAmount: null, receivedDate: '', note: '',
  }
  it('accepts a valid rent draft', () => {
    expect(validateRentLedgerDraft(draft)).toEqual([])
  })
  it('requires label, positive amount and a real date', () => {
    const errors = validateRentLedgerDraft({ ...draft, propertyLabel: ' ', amount: 0, entryDate: '2027-02-30' })
    expect(errors).toHaveLength(3)
  })
  it('requires a received date when a received amount is recorded', () => {
    expect(validateRentLedgerDraft({ ...draft, receivedAmount: 600 })).toHaveLength(1)
    expect(validateRentLedgerDraft({ ...draft, receivedAmount: 600, receivedDate: '2027-01-05' })).toEqual([])
    expect(validateRentLedgerDraft({ ...draft, receivedAmount: -1, receivedDate: '2027-01-05' })).toHaveLength(1)
  })
  it('validates period month format only for rent', () => {
    expect(validateRentLedgerDraft({ ...draft, periodMonth: '2027-13' })).toHaveLength(1)
    expect(validateRentLedgerDraft({ ...draft, kind: 'expense', periodMonth: 'junk' })).toEqual([])
  })
})

describe('rentStatus / outstanding', () => {
  it('walks settled, overdue, due today, upcoming, partial', () => {
    expect(rentStatus(entry({ receivedAmount: 600 }), TODAY)).toBe('settled')
    expect(rentStatus(entry({ receivedAmount: 700 }), TODAY)).toBe('settled')
    expect(rentStatus(entry({ entryDate: '2026-12-01' }), TODAY)).toBe('overdue')
    expect(rentStatus(entry({ entryDate: '2026-12-01', receivedAmount: 100 }), TODAY)).toBe('overdue')
    expect(rentStatus(entry({ entryDate: TODAY }), TODAY)).toBe('due_today')
    expect(rentStatus(entry(), TODAY)).toBe('upcoming')
    expect(rentStatus(entry({ receivedAmount: 100 }), TODAY)).toBe('partial')
    expect(rentStatus(entry({ kind: 'expense' }), TODAY)).toBeNull()
  })
  it('outstanding never goes below zero', () => {
    expect(rentOutstanding(entry({ receivedAmount: 250 }))).toBe(350)
    expect(rentOutstanding(entry({ receivedAmount: 900 }))).toBe(0)
    expect(rentOutstanding(entry({ kind: 'expense' }))).toBe(0)
  })
})

describe('rentDueList', () => {
  it('includes overdue and due within 7 days, excludes settled and far future', () => {
    const list = rentDueList([
      entry({ id: 'overdue', entryDate: '2026-12-01' }),
      entry({ id: 'soon', entryDate: '2027-01-06' }),
      entry({ id: 'far', entryDate: '2027-01-07' }),
      entry({ id: 'settled', entryDate: '2026-12-02', receivedAmount: 600 }),
      entry({ id: 'expense', kind: 'expense', entryDate: '2026-12-01' }),
    ], TODAY)
    expect(list.map((item) => item.entry.id)).toEqual(['overdue', 'soon'])
    expect(list[0]?.outstanding).toBe(600)
  })
})

describe('summarizeRentLedger', () => {
  it('keeps currencies separate and derives deposits held', () => {
    const summaries = summarizeRentLedger([
      entry({ id: 'a', amount: 600, receivedAmount: 600 }),
      entry({ id: 'b', amount: 600, receivedAmount: 200 }),
      entry({ id: 'c', kind: 'expense', amount: 50 }),
      entry({ id: 'd', kind: 'deposit_received', amount: 600 }),
      entry({ id: 'e', kind: 'deposit_returned', amount: 100 }),
      entry({ id: 'f', currency: 'RON', amount: 3000, receivedAmount: 3500 }),
    ])
    expect(summaries).toHaveLength(2)
    const eur = summaries.find((s) => s.currency === 'EUR')
    expect(eur).toMatchObject({
      rentDue: 1200, rentReceived: 800, rentOutstanding: 400,
      expenses: 50, depositsHeld: 500, entryCount: 5,
    })
    // Recorded overpayment stays visible as a negative, not clamped away.
    expect(summaries.find((s) => s.currency === 'RON')?.rentOutstanding).toBe(-500)
  })
  it('years and year filter follow entry dates', () => {
    const rows = [entry({ id: 'a', entryDate: '2026-06-01' }), entry({ id: 'b', entryDate: '2027-01-05' })]
    expect(rentLedgerYears(rows)).toEqual(['2027', '2026'])
    expect(filterRentLedgerYear(rows, '2026').map((e) => e.id)).toEqual(['a'])
    expect(filterRentLedgerYear(rows, null)).toHaveLength(2)
  })
})

describe('buildRentLedgerCsv', () => {
  it('labels rows manual, escapes formulas, states status as of export', () => {
    const csv = buildRentLedgerCsv([
      entry({ propertyLabel: '=SUM(A1:A2)', note: 'a, "b"', entryDate: '2026-12-01' }),
    ], TODAY)
    expect(csv).toContain('source')
    expect(csv).toContain('manual_entry')
    expect(csv).toContain("'=SUM(A1:A2)")
    expect(csv).toContain('"a, ""b"""')
    expect(csv).toContain('Scadență trecută')
    expect(csv.startsWith('\uFEFF')).toBe(true)
  })
})

describe('buildRentDueIcs', () => {
  it('includes unsettled due today/later as all-day events, counts past excluded', () => {
    const result = buildRentDueIcs([
      entry({ id: 'past', entryDate: '2026-12-01' }),
      entry({ id: 'next', entryDate: '2027-01-05', receivedAmount: 100, tenantLabel: 'Ana; Pop' }),
      entry({ id: 'done', entryDate: '2027-01-06', receivedAmount: 600 }),
    ], TODAY, new Date('2026-12-30T10:00:00Z'))
    expect(result.included).toBe(1)
    expect(result.excludedPast).toBe(1)
    expect(result.ics).toContain('DTSTART;VALUE=DATE:20270105')
    expect(result.ics).toContain('DTEND;VALUE=DATE:20270106')
    expect(result.ics).toContain('TRIGGER:-P1D')
    expect(result.ics).toContain('Ana\\; Pop')
    expect(result.ics.replace(/\r\n /g, '')).toContain('nu este o confirmare de plată')
    expect(result.ics).not.toContain('rent-ledger-past')
  })
})

describe('rentReminderText', () => {
  it('asks rather than accuses and carries recorded figures', () => {
    const text = rentReminderText(entry({ tenantLabel: 'Ana', receivedAmount: 100 }))
    expect(text).toContain('Bună ziua, Ana,')
    expect(text).toContain('500 EUR')
    expect(text).toContain('2027-01')
    expect(text).toContain('Dacă ați plătit deja')
  })
})

describe('isRentLedgerMissingError', () => {
  it('detects pre-migration absence only', () => {
    expect(isRentLedgerMissingError({ code: '42P01', message: 'relation rent_ledger_entries' })).toBe(true)
    expect(isRentLedgerMissingError({ code: 'PGRST205', message: 'x' })).toBe(true)
    expect(isRentLedgerMissingError({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(isRentLedgerMissingError(null)).toBe(false)
  })
})
