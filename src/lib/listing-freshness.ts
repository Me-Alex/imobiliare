/**
 * Listing freshness (Phase 81).
 *
 * Inventory: before this phase the only stale logic was the admin
 * data-quality queue (`staleQueue`, published >= 60 days with no recent
 * demand) and a card label derived from `createdAt` ("Publicat acum…")
 * that said nothing about whether the listing is still available.
 * Nothing recorded a confirmation, and zone medians included listings
 * however old their last signal was.
 *
 * Model: the owner/agent can explicitly confirm "still available"
 * (`properties.last_confirmed_at`, migration 20261231030000, queued).
 * Freshness is computed from the most recent recorded signal, in order:
 * confirmation, then publication, then last update, then creation.
 * The basis is always named — an unconfirmed listing is labelled
 * "neconfirmat recent", never "indisponibil": absence of confirmation
 * is not evidence the property is gone.
 *
 * Thresholds: stale after 60 days without a signal (aligned with the
 * data-quality stale queue), expired after 120 days. Expired listings
 * stay visible with a label but are excluded from zone medians
 * (zone-evidence), because a price nobody has re-confirmed in four
 * months should not move a published median. Demo listings get no
 * freshness claim at all; unknown dates stay unknown.
 */

export const FRESHNESS_STALE_DAYS = 60
export const FRESHNESS_EXPIRED_DAYS = 120

const DAY_MS = 86_400_000

export type FreshnessState = 'confirmed' | 'recent' | 'stale' | 'expired' | 'unknown' | 'demo'
export type FreshnessBasis = 'confirmed' | 'published' | 'updated' | 'created' | null

export interface FreshnessInput {
  isDemo?: boolean
  lastConfirmedAt?: string | null
  publishedAt?: string | null
  updatedAt?: string | null
  createdAt?: string | null
}

export interface ListingFreshness {
  state: FreshnessState
  basis: FreshnessBasis
  /** ISO timestamp of the signal used, null when unknown/demo. */
  signalAt: string | null
  /** Whole days since the signal; null when unknown/demo. */
  ageDays: number | null
  /** True only for a recorded confirmation within the stale window. */
  confirmedRecently: boolean
  /** Expired listings are excluded from medians (zone-evidence). */
  excludedFromMedians: boolean
  label: string
  detail: string
}

function validTime(value: string | null | undefined): number | null {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

const BASIS_LABELS: Record<Exclude<FreshnessBasis, null>, string> = {
  confirmed: 'confirmarea disponibilității',
  published: 'publicare',
  updated: 'ultima actualizare înregistrată',
  created: 'crearea anunțului',
}

function agePhrase(ageDays: number): string {
  if (ageDays <= 0) return 'astăzi'
  if (ageDays === 1) return 'ieri'
  return `acum ${ageDays} zile`
}

export function assessFreshness(input: FreshnessInput, now: Date = new Date()): ListingFreshness {
  if (input.isDemo) {
    return {
      state: 'demo', basis: null, signalAt: null, ageDays: null,
      confirmedRecently: false, excludedFromMedians: true,
      label: 'Anunț demonstrativ',
      detail: 'Datele din exemplu nu sunt o confirmare de disponibilitate.',
    }
  }
  const candidates: [Exclude<FreshnessBasis, null>, string | null | undefined][] = [
    ['confirmed', input.lastConfirmedAt],
    ['published', input.publishedAt],
    ['updated', input.updatedAt],
    ['created', input.createdAt],
  ]
  let basis: FreshnessBasis = null
  let signalAt: string | null = null
  let signalTime: number | null = null
  for (const [candidateBasis, value] of candidates) {
    const time = validTime(value)
    if (time !== null) {
      basis = candidateBasis
      signalAt = new Date(time).toISOString()
      signalTime = time
      break
    }
  }
  if (basis === null || signalTime === null) {
    return {
      state: 'unknown', basis: null, signalAt: null, ageDays: null,
      confirmedRecently: false, excludedFromMedians: false,
      label: 'Disponibilitate neconfirmată',
      detail: 'Nu există o dată înregistrată din care să calculăm vechimea anunțului.',
    }
  }
  const ageDays = Math.max(0, Math.floor((now.getTime() - signalTime) / DAY_MS))
  const basisLabel = BASIS_LABELS[basis]
  if (ageDays > FRESHNESS_EXPIRED_DAYS) {
    return {
      state: 'expired', basis, signalAt, ageDays, confirmedRecently: false,
      excludedFromMedians: true,
      label: 'Neconfirmat de mult timp',
      detail: `Ultimul semnal înregistrat (${basisLabel}) este ${agePhrase(ageDays)}. Disponibilitatea nu a fost reconfirmată; anunțul este exclus din medianele de zonă până la reconfirmare.`,
    }
  }
  if (ageDays > FRESHNESS_STALE_DAYS) {
    return {
      state: 'stale', basis, signalAt, ageDays, confirmedRecently: false,
      excludedFromMedians: false,
      label: 'Disponibilitate neconfirmată recent',
      detail: `Ultimul semnal înregistrat (${basisLabel}) este ${agePhrase(ageDays)}. Verifică disponibilitatea înainte de a te baza pe anunț.`,
    }
  }
  if (basis === 'confirmed') {
    return {
      state: 'confirmed', basis, signalAt, ageDays, confirmedRecently: true,
      excludedFromMedians: false,
      label: 'Disponibilitate confirmată',
      detail: `Proprietarul sau agentul a confirmat disponibilitatea ${agePhrase(ageDays)}.`,
    }
  }
  return {
    state: 'recent', basis, signalAt, ageDays, confirmedRecently: false,
    excludedFromMedians: false,
    label: 'Anunț recent, neconfirmat explicit',
    detail: `Ultimul semnal înregistrat (${basisLabel}) este ${agePhrase(ageDays)}; nu există încă o confirmare explicită a disponibilității.`,
  }
}

/** Pre-migration grace: confirmation columns absent. */
export function isFreshnessSchemaMissingError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false
  if (error.code === '42703' || error.code === 'PGRST204') return true
  return /last_confirmed/i.test(error.message ?? '')
    && /does not exist|schema cache|could not find/i.test(error.message ?? '')
}
