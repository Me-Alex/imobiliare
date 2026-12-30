/**
 * Structured offer workflow (Phase 25).
 *
 * Inventory: the case file already had a real negotiation chain —
 * Supabase `property_offers` rows with `parent_offer_id`, `offer_kind`
 * (OFFER | COUNTER_OFFER), `expires_at`, statuses transitioned only via
 * the audited `transition_deal_offer` RPC, participant-only RLS, and a
 * `deal_events` trigger. What was missing: `expires_at` was never set
 * or enforced, terms were one free-text note, the chain rendered as
 * "current + previous" with no linkage or deltas, and nobody was
 * notified. The legacy Prisma `Offer` (staff-only `/api/offers`) is a
 * separate store and is not touched here.
 *
 * Honesty rules:
 * - An offer whose `expires_at` has passed but whose stored status is
 *   still SUBMITTED/COUNTERED is "expired, awaiting update" — the UI
 *   never rewrites history and no scheduler is claimed (none exists).
 * - Accepting in the case file records the parties' agreement in the
 *   dossier; it does not replace the contract concluded separately in
 *   the form the law requires. We neither claim it is legally binding
 *   nor claim it is not — see OFFER_ACCEPTANCE_NOTE.
 * - Structured terms are optional and never inferred: absent means
 *   "not specified", not a default deposit/financing/date.
 */

export const OFFER_FINANCING_TYPES = ['CASH', 'MORTGAGE', 'MIXED', 'UNDECIDED'] as const
export type OfferFinancingType = (typeof OFFER_FINANCING_TYPES)[number]

export const OFFER_FINANCING_LABELS: Record<OfferFinancingType, string> = {
  CASH: 'Numerar (fonduri proprii)',
  MORTGAGE: 'Credit ipotecar',
  MIXED: 'Avans propriu + credit',
  UNDECIDED: 'Încă nedecis',
}

export function isOfferFinancingType(value: unknown): value is OfferFinancingType {
  return typeof value === 'string' && (OFFER_FINANCING_TYPES as readonly string[]).includes(value)
}

/** Structured terms attached to one offer/counter-offer. All optional
 *  except expiry, which the submission form always asks for. */
export interface OfferTerms {
  /** ISO timestamp; after this the offer can no longer be accepted. */
  expiresAt: string
  /** Advance/deposit proposed, in the offer currency. Null = unspecified. */
  depositAmount: number | null
  financingType: OfferFinancingType | null
  /** Proposed completion date, `YYYY-MM-DD`. Null = unspecified. */
  closingTargetDate: string | null
  /** Conditions/contingencies, distinct from the free message. */
  conditions: string | null
}

export const OFFER_EXPIRY_PRESETS = [
  { hours: 48, label: '48 de ore' },
  { hours: 72, label: '72 de ore' },
  { hours: 24 * 7, label: '7 zile' },
] as const

export const OFFER_MAX_EXPIRY_DAYS = 90
export const OFFER_MAX_CLOSING_DAYS = 730
export const OFFER_CONDITIONS_MAX_LENGTH = 1000

export const OFFER_ACCEPTANCE_NOTE =
  'Acceptarea înregistrează acordul părților în dosar. Nu înlocuiește contractul, care se încheie separat, în forma cerută de lege pentru acest tip de tranzacție.'

export type OfferTermsValidation =
  | { ok: true; terms: OfferTerms }
  | { ok: false; error: string }

function validDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Validate raw form/API terms against the offer amount and clock. */
export function validateOfferTerms(
  input: {
    expiresAt?: string | null
    depositAmount?: number | string | null
    financingType?: string | null
    closingTargetDate?: string | null
    conditions?: string | null
  },
  amount: number,
  now: Date = new Date(),
): OfferTermsValidation {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Introdu o sumă mai mare decât zero.' }
  }
  const expiresAt = typeof input.expiresAt === 'string' ? input.expiresAt.trim() : ''
  const expiryTime = Date.parse(expiresAt)
  if (!expiresAt || !Number.isFinite(expiryTime)) {
    return { ok: false, error: 'Alege până când este valabilă oferta.' }
  }
  if (expiryTime <= now.getTime()) {
    return { ok: false, error: 'Valabilitatea ofertei trebuie să fie în viitor.' }
  }
  if (expiryTime - now.getTime() > OFFER_MAX_EXPIRY_DAYS * 24 * 60 * 60 * 1000) {
    return { ok: false, error: `Valabilitatea ofertei poate fi cel mult ${OFFER_MAX_EXPIRY_DAYS} de zile.` }
  }

  let depositAmount: number | null = null
  if (input.depositAmount !== null && input.depositAmount !== undefined && input.depositAmount !== '') {
    depositAmount = Number(input.depositAmount)
    if (!Number.isFinite(depositAmount) || depositAmount < 0) {
      return { ok: false, error: 'Avansul propus trebuie să fie un număr mai mare sau egal cu zero.' }
    }
    if (depositAmount > amount) {
      return { ok: false, error: 'Avansul propus nu poate depăși suma ofertei.' }
    }
  }

  let financingType: OfferFinancingType | null = null
  if (input.financingType) {
    if (!isOfferFinancingType(input.financingType)) {
      return { ok: false, error: 'Alege un tip de finanțare din listă.' }
    }
    financingType = input.financingType
  }

  let closingTargetDate: string | null = null
  if (input.closingTargetDate) {
    closingTargetDate = input.closingTargetDate.trim()
    if (!validDateOnly(closingTargetDate)) {
      return { ok: false, error: 'Data propusă pentru finalizare nu este validă.' }
    }
    const today = now.toISOString().slice(0, 10)
    if (closingTargetDate < today) {
      return { ok: false, error: 'Data propusă pentru finalizare nu poate fi în trecut.' }
    }
    const closingTime = Date.parse(`${closingTargetDate}T00:00:00Z`)
    if (closingTime - now.getTime() > OFFER_MAX_CLOSING_DAYS * 24 * 60 * 60 * 1000) {
      return { ok: false, error: 'Data propusă pentru finalizare este prea îndepărtată.' }
    }
  }

  const conditions = typeof input.conditions === 'string' ? input.conditions.trim() : ''
  if (conditions.length > OFFER_CONDITIONS_MAX_LENGTH) {
    return { ok: false, error: `Condițiile pot avea cel mult ${OFFER_CONDITIONS_MAX_LENGTH} de caractere.` }
  }

  return {
    ok: true,
    terms: {
      expiresAt: new Date(expiryTime).toISOString(),
      depositAmount,
      financingType,
      closingTargetDate,
      conditions: conditions || null,
    },
  }
}

/** Columns added by the Phase 25 migration (expires_at predates it). */
export const OFFER_TERMS_COLUMNS = [
  'deposit_amount',
  'financing_type',
  'closing_target_date',
  'conditions',
] as const

/** Pre-migration failure mode: PostgREST/Postgres missing-column error
 *  naming one of the terms columns. Callers retry without them. */
export function isOfferTermsSchemaMissingError(error: unknown): boolean {
  const record = error && typeof error === 'object' ? (error as Record<string, unknown>) : null
  const message = record && typeof record.message === 'string'
    ? record.message
    : typeof error === 'string' ? error : ''
  const code = record && typeof record.code === 'string' ? record.code : ''
  const namesColumn = OFFER_TERMS_COLUMNS.some(column => message.includes(column))
  if (!namesColumn) return false
  return code === 'PGRST204' || code === '42703'
    || /does not exist|schema cache|could not find/i.test(message)
}

/** Plain-text summary used only on the pre-migration fallback, so terms
 *  the user typed survive as text in `notes` instead of vanishing. */
export function offerTermsSummaryLines(terms: OfferTerms, currency: string): string[] {
  const lines: string[] = []
  if (terms.depositAmount !== null) lines.push(`Avans propus: ${terms.depositAmount} ${currency}`)
  if (terms.financingType) lines.push(`Finanțare: ${OFFER_FINANCING_LABELS[terms.financingType]}`)
  if (terms.closingTargetDate) lines.push(`Finalizare propusă: ${terms.closingTargetDate}`)
  if (terms.conditions) lines.push(`Condiții: ${terms.conditions}`)
  return lines
}

// ─── Chain derivation ──────────────────────────────────────────

export interface OfferChainSource {
  id: string
  parent_offer_id?: string | null
  offer_kind: 'OFFER' | 'COUNTER_OFFER'
  offer_price: number | string
  list_price: number | string
  currency: string
  status: string
  notes?: string | null
  submitted_at?: string | null
  expires_at?: string | null
  created_at: string
  updated_at?: string | null
  deposit_amount?: number | string | null
  financing_type?: string | null
  closing_target_date?: string | null
  conditions?: string | null
}

/** Stored status, plus the clock-derived state we must not fake away. */
export type OfferEffectiveState =
  | 'SUBMITTED' | 'COUNTERED' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'EXPIRED'
  | 'EXPIRED_PENDING' | 'OTHER'

export const OFFER_EFFECTIVE_STATE_LABELS: Record<OfferEffectiveState, string> = {
  SUBMITTED: 'În așteptarea răspunsului',
  COUNTERED: 'Înlocuită de o contraofertă',
  ACCEPTED: 'Acceptată în dosar',
  REJECTED: 'Respinsă',
  WITHDRAWN: 'Retrasă',
  EXPIRED: 'Expirată',
  EXPIRED_PENDING: 'Expirată — starea urmează să fie actualizată',
  OTHER: 'Stare necunoscută',
}

export function offerEffectiveState(
  offer: Pick<OfferChainSource, 'status' | 'expires_at'>,
  now: Date = new Date(),
): OfferEffectiveState {
  const status = offer.status.toUpperCase()
  if ((status === 'SUBMITTED' || status === 'COUNTERED') && offer.expires_at) {
    const expiry = Date.parse(offer.expires_at)
    if (Number.isFinite(expiry) && expiry <= now.getTime()) return 'EXPIRED_PENDING'
  }
  return (['SUBMITTED', 'COUNTERED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'] as const)
    .includes(status as never)
    ? (status as OfferEffectiveState)
    : 'OTHER'
}

export function isOfferExpiredByClock(
  offer: Pick<OfferChainSource, 'status' | 'expires_at'>,
  now: Date = new Date(),
): boolean {
  return offerEffectiveState(offer, now) === 'EXPIRED_PENDING'
}

export interface OfferChainEntry<T extends OfferChainSource = OfferChainSource> {
  offer: T
  /** 1-based position in chronological order. */
  position: number
  /** Parent links followed within this room (0 = first offer). */
  depth: number
  /** True when parent_offer_id points outside the loaded set. */
  parentMissing: boolean
  side: 'client' | 'owner-side'
  sideLabel: string
  effectiveState: OfferEffectiveState
  /** Signed difference vs the parent offer; null across currencies. */
  deltaFromParent: number | null
  /** Signed % vs list price; null when list price is unusable. */
  deltaFromListPercent: number | null
  /** Expiry within 24h while still actionable. */
  expiringSoon: boolean
  terms: {
    depositAmount: number | null
    financingType: OfferFinancingType | null
    closingTargetDate: string | null
    conditions: string | null
  }
}

function offerTime(offer: OfferChainSource): number {
  const time = Date.parse(offer.submitted_at || offer.created_at)
  return Number.isFinite(time) ? time : 0
}

/**
 * Chronological negotiation chain with parent linkage and deltas.
 * Deltas are computed only from recorded amounts in the same currency;
 * nothing is converted or estimated.
 */
export function buildOfferChain<T extends OfferChainSource>(
  offers: readonly T[],
  now: Date = new Date(),
): OfferChainEntry<T>[] {
  const byId = new Map(offers.map(offer => [offer.id, offer]))
  const sorted = [...offers].sort((a, b) => offerTime(a) - offerTime(b) || a.id.localeCompare(b.id))
  return sorted.map((offer, index) => {
    let depth = 0
    let parentMissing = false
    const seen = new Set<string>([offer.id])
    let cursor: OfferChainSource = offer
    while (cursor.parent_offer_id) {
      const parent = byId.get(cursor.parent_offer_id)
      if (!parent) { parentMissing = depth === 0; break }
      if (seen.has(parent.id)) break
      seen.add(parent.id)
      depth += 1
      cursor = parent
    }
    const parent = offer.parent_offer_id ? byId.get(offer.parent_offer_id) : undefined
    const amount = Number(offer.offer_price)
    const parentAmount = parent ? Number(parent.offer_price) : NaN
    const listPrice = Number(offer.list_price)
    const expiry = offer.expires_at ? Date.parse(offer.expires_at) : NaN
    const state = offerEffectiveState(offer, now)
    const deposit = offer.deposit_amount === null || offer.deposit_amount === undefined
      ? null : Number(offer.deposit_amount)
    return {
      offer,
      position: index + 1,
      depth,
      parentMissing,
      side: offer.offer_kind === 'COUNTER_OFFER' ? 'owner-side' : 'client',
      sideLabel: offer.offer_kind === 'COUNTER_OFFER' ? 'Proprietar / agent' : 'Client',
      effectiveState: state,
      deltaFromParent: parent && parent.currency === offer.currency
        && Number.isFinite(amount) && Number.isFinite(parentAmount)
        ? amount - parentAmount
        : null,
      deltaFromListPercent: Number.isFinite(amount) && Number.isFinite(listPrice) && listPrice > 0
        ? ((amount - listPrice) / listPrice) * 100
        : null,
      expiringSoon: state === 'SUBMITTED' && Number.isFinite(expiry)
        && expiry - now.getTime() <= 24 * 60 * 60 * 1000,
      terms: {
        depositAmount: deposit !== null && Number.isFinite(deposit) ? deposit : null,
        financingType: isOfferFinancingType(offer.financing_type) ? offer.financing_type : null,
        closingTargetDate: offer.closing_target_date || null,
        conditions: offer.conditions?.trim() || null,
      },
    }
  })
}

// ─── Notifications (copy/dedupe; fan-out lives in the API route) ──

export function dealOfferDedupeKey(offerId: string, status: string, email: string): string {
  return `deal-offer:${offerId}:${status.toUpperCase()}:${email.trim().toLowerCase()}`
}

/**
 * Participant notification copy. Amounts and conditions stay in the
 * case file; the notification only says something changed there.
 */
export function dealOfferNotificationCopy(input: {
  offerKind: string
  status: string
  propertyTitle: string
}): { title: string; message: string } {
  const status = input.status.toUpperCase()
  const what = input.offerKind === 'COUNTER_OFFER' ? 'contraofertă' : 'ofertă'
  const title = status === 'ACCEPTED'
    ? `Oferta a fost acceptată în dosar: ${input.propertyTitle}`
    : status === 'REJECTED'
      ? `Oferta a fost respinsă: ${input.propertyTitle}`
      : status === 'WITHDRAWN'
        ? `Oferta a fost retrasă: ${input.propertyTitle}`
        : status === 'EXPIRED'
          ? `Oferta a expirat: ${input.propertyTitle}`
          : `O ${what} nouă în dosar: ${input.propertyTitle}`
  const message = status === 'ACCEPTED'
    ? `Oferta a fost acceptată în dosarul de tranzacție pentru „${input.propertyTitle}”. ${OFFER_ACCEPTANCE_NOTE} Deschide dosarul pentru detaliile înregistrate.`
    : `Există o actualizare a negocierii în dosarul de tranzacție pentru „${input.propertyTitle}”. Deschide dosarul pentru sumă, condiții și termenul de valabilitate.`
  return { title, message }
}
