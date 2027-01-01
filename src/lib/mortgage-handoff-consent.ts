/**
 * Mortgage lead handoff consent (Phase 115).
 *
 * Inventory: the calculator compared user-entered scenarios and the
 * buyer plan saved browser-locally, but there was no record of what a
 * user agreed to share for a mortgage handoff, and no honest boundary
 * between "consent recorded" and "sent to a lender". HQS has no lender
 * partner configured, so this phase deliberately does NOT send
 * anything and invents no lender/broker: it records an explicit,
 * revocable consent with the exact field scope and a snapshot of the
 * values the user ticked, shows that scope before saving, and lets
 * the user copy the summary to hand over themselves. A future real
 * handoff would need a named recipient and a separate confirmation.
 *
 * Privacy: the payload is built by one door (`buildHandoffPayload`)
 * from ticked fields only; unticked values have no field to land in.
 * Consent text is versioned; revoking stamps the record, and a
 * revoked record is never presented as active consent.
 */

export const MORTGAGE_CONSENT_TEXT_VERSION = 'mortgage-handoff-v1'
export const MORTGAGE_CONSENT_TEXT =
  'Sunt de acord ca datele bifate mai jos să fie pregătite pentru o discuție despre credit ipotecar. ' +
  'Înțeleg că HQS nu trimite nimic acum către vreo bancă sau broker (nu există un partener configurat), ' +
  'că acest consimțământ rămâne înregistrat în contul meu și că îl pot revoca oricând. ' +
  'Orice transmitere viitoare către un destinatar numit ar cere confirmarea mea separată.'
export const MORTGAGE_HANDOFF_HONESTY =
  'Consimțământ înregistrat, nimic trimis. Nu există bancă sau broker partener configurat; ' +
  'poți copia rezumatul și îl poți da tu cui alegi.'

export const HANDOFF_FIELDS = [
  { key: 'name', label: 'Nume', group: 'contact' },
  { key: 'email', label: 'Email', group: 'contact' },
  { key: 'phone', label: 'Telefon', group: 'contact' },
  { key: 'propertyPrice', label: 'Prețul proprietății vizate', group: 'credit' },
  { key: 'downPayment', label: 'Avans disponibil', group: 'credit' },
  { key: 'loanTermYears', label: 'Perioadă dorită (ani)', group: 'credit' },
  { key: 'monthlyIncome', label: 'Venit lunar net declarat', group: 'credit' },
  { key: 'existingObligations', label: 'Obligații lunare existente', group: 'credit' },
  { key: 'zoneInterest', label: 'Zona de interes', group: 'credit' },
] as const

export type HandoffFieldKey = (typeof HANDOFF_FIELDS)[number]['key']
const FIELD_KEYS = new Set<string>(HANDOFF_FIELDS.map((f) => f.key))

export interface HandoffValues {
  name?: string | null
  email?: string | null
  phone?: string | null
  propertyPrice?: number | null
  downPayment?: number | null
  loanTermYears?: number | null
  monthlyIncome?: number | null
  existingObligations?: number | null
  zoneInterest?: string | null
}

export type HandoffPayload = Partial<Record<HandoffFieldKey, string | number>>

function cleanValue(key: HandoffFieldKey, value: string | number | null | undefined): string | number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null
  }
  const trimmed = value.replace(/\s+/g, ' ').trim()
  if (!trimmed) return null
  return trimmed.slice(0, key === 'zoneInterest' ? 120 : 200)
}

/** The one door: only ticked, non-empty fields enter the payload. */
export function buildHandoffPayload(
  selected: readonly string[],
  values: HandoffValues,
): { payload: HandoffPayload; scope: HandoffFieldKey[]; missing: HandoffFieldKey[] } {
  const payload: HandoffPayload = {}
  const scope: HandoffFieldKey[] = []
  const missing: HandoffFieldKey[] = []
  for (const field of HANDOFF_FIELDS) {
    if (!selected.includes(field.key)) continue
    const value = cleanValue(field.key, values[field.key])
    if (value === null) {
      missing.push(field.key)
    } else {
      payload[field.key] = value
      scope.push(field.key)
    }
  }
  return { payload, scope, missing }
}

export function handoffFieldLabel(key: string): string {
  return HANDOFF_FIELDS.find((f) => f.key === key)?.label ?? key
}

export function formatHandoffValue(key: HandoffFieldKey, value: string | number): string {
  if (typeof value === 'number') {
    return key === 'loanTermYears'
      ? `${value} ani`
      : `${value.toLocaleString('ro-RO')} EUR`
  }
  return value
}

/** Romanian validation; null = ready to record consent. */
export function mortgageConsentError(input: {
  selected: readonly string[]
  values: HandoffValues
  consentChecked: boolean
}): string | null {
  if (!input.consentChecked) return 'Bifează consimțământul explicit pentru a înregistra acordul.'
  const unknown = input.selected.filter((key) => !FIELD_KEYS.has(key))
  if (unknown.length) return 'Una dintre categoriile de date alese nu este validă.'
  const { scope, missing } = buildHandoffPayload(input.selected, input.values)
  if (missing.length) {
    return `Completează sau debifează: ${missing.map(handoffFieldLabel).join(', ')}.`
  }
  if (!scope.length) return 'Alege cel puțin o categorie de date de partajat.'
  if (!scope.some((key) => key === 'email' || key === 'phone')) {
    return 'Alege emailul sau telefonul, altfel nimeni nu te poate contacta pentru discuție.'
  }
  const price = input.values.propertyPrice
  const down = input.values.downPayment
  if (typeof price === 'number' && typeof down === 'number' && down > price) {
    return 'Avansul nu poate depăși prețul proprietății.'
  }
  return null
}

export interface MortgageConsentRecord {
  id: string
  status: 'granted' | 'revoked'
  scope: HandoffFieldKey[]
  payload: HandoffPayload
  consentTextVersion: string
  createdAt: string
  revokedAt: string | null
}

export function parseMortgageConsentRow(row: unknown): MortgageConsentRecord | null {
  if (!row || typeof row !== 'object') return null
  const r = row as Record<string, unknown>
  if (typeof r.id !== 'string') return null
  const scope = Array.isArray(r.scope)
    ? r.scope.filter((key): key is HandoffFieldKey => typeof key === 'string' && FIELD_KEYS.has(key))
    : []
  const payload: HandoffPayload = {}
  if (r.payload && typeof r.payload === 'object' && !Array.isArray(r.payload)) {
    for (const key of scope) {
      const value = cleanValue(key, (r.payload as Record<string, unknown>)[key] as string | number | null)
      if (value !== null) payload[key] = value
    }
  }
  return {
    id: r.id,
    status: r.status === 'revoked' || typeof r.revoked_at === 'string' ? 'revoked' : 'granted',
    scope,
    payload,
    consentTextVersion: typeof r.consent_text_version === 'string' ? r.consent_text_version : '',
    createdAt: typeof r.created_at === 'string' ? r.created_at : '',
    revokedAt: typeof r.revoked_at === 'string' ? r.revoked_at : null,
  }
}

/** Copyable summary the user can hand over themselves. */
export function mortgageHandoffSummary(record: {
  scope: readonly HandoffFieldKey[]
  payload: HandoffPayload
  status: 'granted' | 'revoked'
  createdAt?: string
}): string {
  const lines = [
    'Rezumat pentru discuție credit ipotecar — HQS Imobiliare',
    record.status === 'revoked'
      ? 'Stare: consimțământ REVOCAT — datele de mai jos nu mai sunt acoperite de un acord activ.'
      : 'Stare: consimțământ înregistrat în cont; HQS nu a trimis nimic către vreo bancă sau broker.',
  ]
  if (record.createdAt) lines.push(`Înregistrat la: ${record.createdAt}`)
  lines.push('', 'Date acceptate spre partajare:')
  for (const key of record.scope) {
    const value = record.payload[key]
    if (value !== undefined) lines.push(`- ${handoffFieldLabel(key)}: ${formatHandoffValue(key, value)}`)
  }
  lines.push('', MORTGAGE_HANDOFF_HONESTY)
  return lines.join('\n')
}

/** Pre-migration grace: table absent → consent cannot be recorded yet. */
export function isMortgageConsentMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  if (['42P01', 'PGRST205', 'PGRST204'].includes(String(record.code ?? ''))) return true
  return typeof record.message === 'string'
    && /mortgage_handoff_consents/.test(record.message)
    && /(does not exist|not find|schema cache)/i.test(record.message)
}
