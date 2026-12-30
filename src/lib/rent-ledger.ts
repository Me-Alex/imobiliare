import { escapeCsvCell } from './listing-import-export'
import { escapeIcsText, foldIcsLine, isRealDate } from './viewing-day-planner'

/**
 * Landlord rent ledger (Phase 45): manual entries only.
 *
 * Honesty constraints:
 * - Every row is typed in by the landlord. HQS does not process rent
 *   payments, does not connect to a bank, and cannot verify that money
 *   moved: "received" means "the landlord recorded it as received",
 *   never "payment confirmed". There is no payment button and no
 *   collection claim anywhere in this module.
 * - There is no scheduler behind the due list. It is computed when the
 *   page is opened, from the recorded rows. The only reminder channels
 *   are ones the landlord drives themselves: a downloadable .ics file
 *   they import into their own calendar (a static copy — later edits
 *   here do not update it, and whether an alarm fires is the calendar
 *   app's decision), and a copyable reminder text they send through
 *   whatever channel they already use. Nothing is emailed, pushed or
 *   messaged by HQS.
 * - EUR and RON are never summed together. Summaries are per currency,
 *   and outstanding is the recorded due minus the recorded received —
 *   a bookkeeping figure from manual rows, not a legal debt statement.
 * - Overdue means "due date passed and no (full) receipt recorded".
 *   If the landlord forgot to record a payment, the ledger will say
 *   overdue; the UI states that instead of accusing the tenant.
 */

export const RENT_LEDGER_KINDS = [
  'rent',
  'expense',
  'deposit_received',
  'deposit_returned',
  'other_income',
] as const
export type RentLedgerKind = (typeof RENT_LEDGER_KINDS)[number]

export const RENT_LEDGER_KIND_LABELS: Record<RentLedgerKind, string> = {
  rent: 'Chirie de încasat',
  expense: 'Cheltuială',
  deposit_received: 'Garanție primită',
  deposit_returned: 'Garanție returnată',
  other_income: 'Alt venit',
}

export const RENT_LEDGER_CURRENCIES = ['EUR', 'RON'] as const
export type RentLedgerCurrency = (typeof RENT_LEDGER_CURRENCIES)[number]

export const RENT_LEDGER_LABEL_MAX = 160
export const RENT_LEDGER_TENANT_MAX = 120
export const RENT_LEDGER_NOTE_MAX = 500
export const RENT_LEDGER_AMOUNT_MAX = 1_000_000
/** Due list window: overdue plus due within this many days. */
export const RENT_DUE_SOON_DAYS = 7

export const RENT_LEDGER_HONESTY =
  'Registru manual: notezi tu ce ai de încasat și ce ai primit. HQS nu '
  + 'procesează plăți, nu se conectează la bancă și nu verifică '
  + 'încasările — „primit” înseamnă „notat de tine ca primit”. Lista de '
  + 'scadențe se calculează când deschizi pagina; nu există mementouri '
  + 'automate prin email sau notificări. Poți descărca un fișier .ics '
  + 'pentru calendarul tău (o copie statică: modificările ulterioare de '
  + 'aici nu o actualizează) sau copia un text de reamintire pe care îl '
  + 'trimiți tu.'

/** One ledger row as stored (explicit shape; no implicit columns). */
export interface RentLedgerEntry {
  id: string
  /** Linked listing, or null for an off-platform / unlisted property. */
  propertyId: string | null
  /** Snapshot label shown even if the listing is later archived. */
  propertyLabel: string
  /** Free-text tenant label the landlord chose; never a verified identity. */
  tenantLabel: string | null
  kind: RentLedgerKind
  /** Rent: amount due. Other kinds: the recorded amount. Always > 0. */
  amount: number
  currency: RentLedgerCurrency
  /** Rent: due date. Other kinds: date of the expense/deposit/income. */
  entryDate: string
  /** Optional period the rent covers, YYYY-MM. Rent rows only. */
  periodMonth: string | null
  /** Rent only: manually recorded received amount; null = none recorded. */
  receivedAmount: number | null
  /** Rent only: date the landlord recorded receiving it. */
  receivedDate: string | null
  note: string | null
  createdAt: string
  updatedAt: string
}

/** Row shape returned by Supabase (snake_case, numerics may be strings). */
export interface RentLedgerRow {
  id: string
  property_id: string | null
  property_label: string
  tenant_label: string | null
  kind: string
  amount: number | string
  currency: string
  entry_date: string
  period_month: string | null
  received_amount: number | string | null
  received_date: string | null
  note: string | null
  created_at: string
  updated_at: string
}

function finiteAmount(value: number | string | null): number | null {
  if (value === null || value === '') return null
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Normalise a stored row, dropping (null) anything that cannot be a
 * valid manual entry rather than repairing it by guessing.
 */
export function normalizeRentLedgerRow(row: RentLedgerRow): RentLedgerEntry | null {
  if (!RENT_LEDGER_KINDS.includes(row.kind as RentLedgerKind)) return null
  if (!RENT_LEDGER_CURRENCIES.includes(row.currency as RentLedgerCurrency)) return null
  const amount = finiteAmount(row.amount)
  if (amount === null || amount <= 0 || amount > RENT_LEDGER_AMOUNT_MAX) return null
  if (!isRealDate(row.entry_date)) return null
  const label = row.property_label?.trim()
  if (!label) return null
  const kind = row.kind as RentLedgerKind
  const receivedAmount = kind === 'rent' ? finiteAmount(row.received_amount) : null
  if (receivedAmount !== null && (receivedAmount < 0 || receivedAmount > RENT_LEDGER_AMOUNT_MAX)) {
    return null
  }
  return {
    id: row.id,
    propertyId: row.property_id,
    propertyLabel: label,
    tenantLabel: row.tenant_label?.trim() || null,
    kind,
    amount,
    currency: row.currency as RentLedgerCurrency,
    entryDate: row.entry_date,
    periodMonth: kind === 'rent' && row.period_month && /^\d{4}-(0[1-9]|1[0-2])$/.test(row.period_month)
      ? row.period_month
      : null,
    receivedAmount,
    receivedDate: kind === 'rent' && row.received_date && isRealDate(row.received_date)
      ? row.received_date
      : null,
    note: row.note?.trim() || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export interface RentLedgerDraft {
  propertyId: string | null
  propertyLabel: string
  tenantLabel: string
  kind: RentLedgerKind
  amount: number | null
  currency: RentLedgerCurrency
  entryDate: string
  periodMonth: string
  receivedAmount: number | null
  receivedDate: string
  note: string
}

/** Romanian validation messages; empty array = the draft can be saved. */
export function validateRentLedgerDraft(draft: RentLedgerDraft): string[] {
  const errors: string[] = []
  if (!draft.propertyLabel.trim()) errors.push('Numele proprietății este obligatoriu.')
  if (draft.propertyLabel.trim().length > RENT_LEDGER_LABEL_MAX) {
    errors.push(`Numele proprietății poate avea cel mult ${RENT_LEDGER_LABEL_MAX} de caractere.`)
  }
  if (draft.tenantLabel.trim().length > RENT_LEDGER_TENANT_MAX) {
    errors.push(`Eticheta chiriașului poate avea cel mult ${RENT_LEDGER_TENANT_MAX} de caractere.`)
  }
  if (draft.note.trim().length > RENT_LEDGER_NOTE_MAX) {
    errors.push(`Nota poate avea cel mult ${RENT_LEDGER_NOTE_MAX} de caractere.`)
  }
  if (draft.amount === null || !Number.isFinite(draft.amount) || draft.amount <= 0) {
    errors.push('Suma trebuie să fie mai mare decât 0.')
  } else if (draft.amount > RENT_LEDGER_AMOUNT_MAX) {
    errors.push(`Suma poate fi cel mult ${RENT_LEDGER_AMOUNT_MAX.toLocaleString('ro-RO')}.`)
  }
  if (!isRealDate(draft.entryDate)) {
    errors.push(draft.kind === 'rent' ? 'Data scadenței nu este validă.' : 'Data nu este validă.')
  }
  if (draft.kind === 'rent') {
    if (draft.periodMonth && !/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.periodMonth)) {
      errors.push('Luna acoperită trebuie să fie în formatul AAAA-LL.')
    }
    if (draft.receivedAmount !== null) {
      if (!Number.isFinite(draft.receivedAmount) || draft.receivedAmount < 0) {
        errors.push('Suma primită notată nu poate fi negativă.')
      } else if (draft.receivedAmount > 0 && !isRealDate(draft.receivedDate)) {
        errors.push('Dacă notezi o sumă primită, adaugă și data primirii.')
      }
    }
    if (draft.receivedDate && !isRealDate(draft.receivedDate)) {
      errors.push('Data primirii nu este validă.')
    }
  }
  return errors
}

export type RentStatus = 'settled' | 'partial' | 'overdue' | 'due_today' | 'upcoming'

export const RENT_STATUS_LABELS: Record<RentStatus, string> = {
  settled: 'Notat ca primit integral',
  partial: 'Notat ca primit parțial',
  overdue: 'Scadență trecută, fără încasare notată integral',
  due_today: 'Scadent azi, fără încasare notată integral',
  upcoming: 'Scadență viitoare',
}

/** Derived from the manual row + today (Europe/Bucharest date string). */
export function rentStatus(entry: RentLedgerEntry, today: string): RentStatus | null {
  if (entry.kind !== 'rent') return null
  const received = entry.receivedAmount ?? 0
  if (received >= entry.amount) return 'settled'
  if (entry.entryDate < today) return 'overdue'
  if (entry.entryDate === today) return 'due_today'
  return received > 0 ? 'partial' : 'upcoming'
}

/** Recorded outstanding for one rent row; 0 once settled/overpaid. */
export function rentOutstanding(entry: RentLedgerEntry): number {
  if (entry.kind !== 'rent') return 0
  return Math.max(0, entry.amount - (entry.receivedAmount ?? 0))
}

function addDays(date: string, days: number): string {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, day + days))
  return next.toISOString().slice(0, 10)
}

export interface RentDueItem {
  entry: RentLedgerEntry
  status: RentStatus
  outstanding: number
}

/**
 * The on-open due list: unsettled rent rows overdue, due today, or due
 * within RENT_DUE_SOON_DAYS. Computed from recorded rows only — this is
 * not a reminder service and nothing is sent anywhere.
 */
export function rentDueList(
  entries: readonly RentLedgerEntry[],
  today: string,
): RentDueItem[] {
  const horizon = addDays(today, RENT_DUE_SOON_DAYS)
  return entries
    .filter((entry) => entry.kind === 'rent' && entry.entryDate <= horizon)
    .map((entry) => ({
      entry,
      status: rentStatus(entry, today) as RentStatus,
      outstanding: rentOutstanding(entry),
    }))
    .filter((item) => item.status !== 'settled')
    .sort((a, b) => a.entry.entryDate.localeCompare(b.entry.entryDate))
}

export interface RentCurrencySummary {
  currency: RentLedgerCurrency
  /** Sum of recorded rent due amounts. */
  rentDue: number
  /** Sum of manually recorded received amounts on rent rows. */
  rentReceived: number
  /** rentDue - rentReceived; may be negative if overpayment was recorded. */
  rentOutstanding: number
  expenses: number
  otherIncome: number
  /** Deposits recorded received minus recorded returned. */
  depositsHeld: number
  entryCount: number
}

/** Per-currency summaries; currencies present in the rows only, never merged. */
export function summarizeRentLedger(
  entries: readonly RentLedgerEntry[],
): RentCurrencySummary[] {
  const byCurrency = new Map<RentLedgerCurrency, RentCurrencySummary>()
  for (const entry of entries) {
    let summary = byCurrency.get(entry.currency)
    if (!summary) {
      summary = {
        currency: entry.currency,
        rentDue: 0,
        rentReceived: 0,
        rentOutstanding: 0,
        expenses: 0,
        otherIncome: 0,
        depositsHeld: 0,
        entryCount: 0,
      }
      byCurrency.set(entry.currency, summary)
    }
    summary.entryCount += 1
    switch (entry.kind) {
      case 'rent':
        summary.rentDue += entry.amount
        summary.rentReceived += entry.receivedAmount ?? 0
        break
      case 'expense':
        summary.expenses += entry.amount
        break
      case 'other_income':
        summary.otherIncome += entry.amount
        break
      case 'deposit_received':
        summary.depositsHeld += entry.amount
        break
      case 'deposit_returned':
        summary.depositsHeld -= entry.amount
        break
    }
  }
  for (const summary of byCurrency.values()) {
    summary.rentOutstanding = summary.rentDue - summary.rentReceived
  }
  return [...byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency))
}

/** Years present in the rows (by entry date), newest first. */
export function rentLedgerYears(entries: readonly RentLedgerEntry[]): string[] {
  return [...new Set(entries.map((entry) => entry.entryDate.slice(0, 4)))].sort().reverse()
}

export function filterRentLedgerYear(
  entries: readonly RentLedgerEntry[],
  year: string | null,
): RentLedgerEntry[] {
  if (!year) return [...entries]
  return entries.filter((entry) => entry.entryDate.startsWith(`${year}-`))
}

export const RENT_LEDGER_CSV_COLUMNS = [
  'entry_date',
  'period_month',
  'property',
  'tenant_label',
  'kind',
  'amount',
  'currency',
  'received_amount',
  'received_date',
  'outstanding_recorded',
  'status_as_of_export',
  'source',
  'note',
] as const

/**
 * CSV export of exactly the rows passed in (the UI passes the filtered
 * set and says so). Every row is labelled source=manual_entry and the
 * status column is named as-of-export, because both facts matter once
 * the file leaves the page. Formula-injection escaping is the shared
 * Phase 36 rule.
 */
export function buildRentLedgerCsv(
  entries: readonly RentLedgerEntry[],
  today: string,
): string {
  const lines = [RENT_LEDGER_CSV_COLUMNS.join(',')]
  const sorted = [...entries].sort((a, b) => a.entryDate.localeCompare(b.entryDate))
  for (const entry of sorted) {
    const status = rentStatus(entry, today)
    const cells: Record<(typeof RENT_LEDGER_CSV_COLUMNS)[number], string> = {
      entry_date: escapeCsvCell(entry.entryDate),
      period_month: escapeCsvCell(entry.periodMonth ?? ''),
      property: escapeCsvCell(entry.propertyLabel),
      tenant_label: escapeCsvCell(entry.tenantLabel ?? ''),
      kind: escapeCsvCell(RENT_LEDGER_KIND_LABELS[entry.kind]),
      amount: String(entry.amount),
      currency: escapeCsvCell(entry.currency),
      received_amount: entry.receivedAmount === null ? '' : String(entry.receivedAmount),
      received_date: escapeCsvCell(entry.receivedDate ?? ''),
      outstanding_recorded: entry.kind === 'rent' ? String(rentOutstanding(entry)) : '',
      status_as_of_export: escapeCsvCell(status ? RENT_STATUS_LABELS[status] : ''),
      source: 'manual_entry',
      note: escapeCsvCell(entry.note ?? ''),
    }
    lines.push(RENT_LEDGER_CSV_COLUMNS.map((column) => cells[column]).join(','))
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

export interface RentIcsResult {
  ics: string
  included: number
  /** Unsettled rent rows whose due date already passed (no useful event). */
  excludedPast: number
}

/**
 * All-day .ics events for unsettled rent due today or later, with a
 * one-day-before alarm the importing calendar may or may not honour.
 * Static copy: re-download after edits; nothing syncs back.
 */
export function buildRentDueIcs(
  entries: readonly RentLedgerEntry[],
  today: string,
  now: Date = new Date(),
): RentIcsResult {
  const unsettled = entries.filter(
    (entry) => entry.kind === 'rent' && rentStatus(entry, today) !== 'settled',
  )
  const upcoming = unsettled
    .filter((entry) => entry.entryDate >= today)
    .sort((a, b) => a.entryDate.localeCompare(b.entryDate))
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HQS Imobiliare//Registru chirii manual//RO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ]
  for (const entry of upcoming) {
    const outstanding = rentOutstanding(entry)
    const summary = `Scadență chirie notată manual: ${entry.propertyLabel}`
    const description = [
      `Sumă de încasat notată manual: ${outstanding.toLocaleString('ro-RO')} ${entry.currency}`
        + (entry.receivedAmount ? ` (din ${entry.amount.toLocaleString('ro-RO')} ${entry.currency}, rest notat ca primit)` : ''),
      entry.periodMonth ? `Perioadă: ${entry.periodMonth}` : '',
      entry.tenantLabel ? `Chiriaș (etichetă notată de proprietar): ${entry.tenantLabel}` : '',
      'Înregistrare manuală în HQS Imobiliare — nu este o confirmare de plată sau o notificare trimisă chiriașului.',
    ].filter(Boolean).join('\n')
    lines.push(
      'BEGIN:VEVENT',
      `UID:rent-ledger-${entry.id}@hqsimobiliare.ro`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${entry.entryDate.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${addDays(entry.entryDate, 1).replace(/-/g, '')}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(description)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(summary)}`,
      'TRIGGER:-P1D',
      'END:VALARM',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return {
    ics: `${lines.map(foldIcsLine).join('\r\n')}\r\n`,
    included: upcoming.length,
    excludedPast: unsettled.length - upcoming.length,
  }
}

/**
 * Copyable reminder text for the landlord to send themselves. HQS does
 * not send it; the wording asks rather than accuses, because the ledger
 * only knows what was recorded.
 */
export function rentReminderText(entry: RentLedgerEntry): string {
  const outstanding = rentOutstanding(entry)
  const period = entry.periodMonth ? ` pentru perioada ${entry.periodMonth}` : ''
  const greeting = entry.tenantLabel ? `Bună ziua, ${entry.tenantLabel},` : 'Bună ziua,'
  return [
    greeting,
    `vă reamintesc de chiria${period} pentru ${entry.propertyLabel}: `
      + `${outstanding.toLocaleString('ro-RO')} ${entry.currency}, cu scadența la ${entry.entryDate}.`,
    'Dacă ați plătit deja, vă rog să ignorați mesajul și să-mi confirmați, ca să actualizez evidența.',
    'Mulțumesc!',
  ].join('\n')
}

/** Pre-migration grace: table absent until the 21st queued migration runs. */
export function isRentLedgerMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  const message = typeof record.message === 'string' ? record.message : ''
  return (
    record.code === '42P01'
    || record.code === 'PGRST205'
    || /rent_ledger_entries/.test(message)
  )
}
