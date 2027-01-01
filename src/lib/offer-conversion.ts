/**
 * Offer-to-deal conversion summary (Phase 107), pure logic.
 *
 * Acceptance converts the offer into the deal dosar in the audited
 * `transition_deal_offer` RPC (migration 20270101040000): terms are
 * snapshotted onto deal_rooms, parties ensured as participants,
 * contract requirements added, orphan offers get a room created.
 * `accepted_offer_id` is unique and finalized offers cannot
 * transition again, so conversion is idempotent — no duplicate
 * dosar, no second snapshot.
 *
 * Honesty: pre-migration the snapshot columns do not exist, so the
 * summary is derived from the accepted offer row and labelled
 * derived. Unspecified terms stay "nespecificat", never defaulted.
 * The snapshot records the parties' agreement in the dosar; it does
 * not replace the contract concluded separately in legal form.
 */

import { isOfferFinancingType, OFFER_FINANCING_LABELS } from './offer-workflow'
import type { DealOffer, DealRoom } from './transaction-workspace-core'

export const CONVERSION_COLUMNS = [
  'accepted_offer_id', 'agreed_price', 'agreed_currency',
  'agreed_deposit_amount', 'agreed_financing_type',
  'agreed_closing_target_date', 'agreed_conditions',
  'agreement_recorded_at',
] as const

export function isConversionSchemaMissingError(error: unknown): boolean {
  const record = error && typeof error === 'object'
    ? (error as Record<string, unknown>) : null
  const message = record && typeof record.message === 'string'
    ? record.message
    : typeof error === 'string' ? error : ''
  const code = record && typeof record.code === 'string' ? record.code : ''
  if (!CONVERSION_COLUMNS.some((column) => message.includes(column))) return false
  return code === 'PGRST204' || code === '42703'
    || /does not exist|schema cache|could not find/i.test(message)
}

export interface OfferConversion {
  offerId: string
  /** True when terms come from the deal_rooms snapshot (post-migration). */
  snapshotted: boolean
  price: number | null
  currency: string
  depositAmount: number | null
  financingLabel: string | null
  closingTargetDate: string | null
  conditions: string | null
  recordedAt: string | null
  /** Romanian party lines present in the dosar; missing named honestly. */
  parties: string[]
  missingParties: string[]
  summary: string
}

function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

const PARTY_LABELS = [
  ['primary_client_id', 'Client'],
  ['owner_id', 'Proprietar'],
  ['agent_id', 'Agent'],
] as const

/**
 * Conversion summary for a room, or null when no offer was accepted.
 * The accepted offer is the snapshot's offer when present, else the
 * (single) ACCEPTED offer row — the RPC rejects competing accepts.
 */
export function offerConversion(room: DealRoom): OfferConversion | null {
  const offers = room.property_offers ?? []
  const accepted = offers.find((offer) => offer.id === room.accepted_offer_id)
    ?? offers.find((offer) => offer.status === 'ACCEPTED')
  if (!accepted && !room.accepted_offer_id) return null

  const snapshotted = Boolean(room.accepted_offer_id)
    && toNumber(room.agreed_price) !== null
  const price = snapshotted
    ? toNumber(room.agreed_price)
    : toNumber(accepted?.offer_price)
  const currency = (snapshotted ? room.agreed_currency : accepted?.currency) || 'EUR'
  const depositAmount = snapshotted
    ? toNumber(room.agreed_deposit_amount)
    : toNumber(accepted?.deposit_amount)
  const financing = snapshotted
    ? room.agreed_financing_type
    : accepted?.financing_type
  const closingTargetDate = (snapshotted
    ? room.agreed_closing_target_date
    : accepted?.closing_target_date) ?? null
  const conditions = (snapshotted
    ? room.agreed_conditions
    : accepted?.conditions) ?? null

  const participantIds = new Set(
    (room.deal_participants ?? []).map((participant) => participant.profile_id),
  )
  const parties: string[] = []
  const missingParties: string[] = []
  for (const [field, label] of PARTY_LABELS) {
    const profileId = room[field]
    if (profileId && participantIds.has(profileId)) parties.push(label)
    else if (profileId) missingParties.push(`${label} (nu este participant în dosar)`)
    else missingParties.push(`${label} (necompletat în dosar)`)
  }

  const priceLabel = price !== null
    ? `${price.toLocaleString('ro-RO')} ${currency}`
    : 'preț neînregistrat'
  return {
    offerId: accepted?.id ?? room.accepted_offer_id ?? '',
    snapshotted,
    price,
    currency,
    depositAmount,
    financingLabel: isOfferFinancingType(financing)
      ? OFFER_FINANCING_LABELS[financing] : null,
    closingTargetDate,
    conditions,
    recordedAt: room.agreement_recorded_at ?? null,
    parties,
    missingParties,
    summary: snapshotted
      ? `Ofertă acceptată și înregistrată în dosar: ${priceLabel}.`
      : `Ofertă acceptată: ${priceLabel} (termeni derivați din ofertă; instantaneul în dosar se activează după migrare).`,
  }
}

export type { DealOffer }
