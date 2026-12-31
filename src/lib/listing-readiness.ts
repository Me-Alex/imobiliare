/**
 * Listing readiness quality gate (Phase 79, real-listings preparation).
 *
 * Inventoried existing pieces this extends, unchanged:
 * - CSV import dry-run (`previewListingImport`, Phase 36): hard
 *   validation errors + duplicate detection. It publishes valid rows
 *   immediately, exactly like the form — so the moment to catch a
 *   thin or implausible listing is the dry-run, before confirm.
 * - Quality coach (Phase 43) over the 11-criterion rubric for
 *   already-published own listings; admin data-quality queues
 *   (Phase 17/62) for duplicates/stale/trust gaps after the fact.
 * - Trust fields (Phase 5) are NOT carried by CSV import: imported
 *   listings start with trust undeclared, which this gate states.
 *
 * This gate is warnings-only by design: it never blocks a valid row,
 * never edits or invents data (no filled photos, prices, or trust
 * values), and its price checks are digit/currency-error heuristics
 * with exported thresholds — not market valuation and not a claim
 * about what a property should cost. A "ready" verdict means no
 * warning fired on the fields provided; fields the source does not
 * carry (trust on import) are reported as unknown, not passed.
 */

import { ZONES } from './constants'
import type { ListingImportDraft, ListingImportPreview } from './listing-import-export'
import { PHOTO_MAX_COUNT } from './photo-standards'

/** Below this many photos a listing reads as thin (coach photo criterion). */
export const READINESS_MIN_PHOTOS = 5
export const READINESS_MIN_DESCRIPTION_CHARS = 80
/**
 * Digit-error heuristics, EUR only (other currencies are not judged):
 * a sale under this looks like a rent or a missing digit; a monthly
 * rent over this looks like a sale price. Heuristic, labelled as such
 * in every message — the operator decides, the gate only asks.
 */
export const READINESS_SALE_MIN_EUR = 10_000
export const READINESS_RENT_MAX_EUR = 20_000
export const READINESS_PRICE_PER_SQM_MIN_EUR = 100
export const READINESS_PRICE_PER_SQM_MAX_EUR = 20_000

export interface ListingReadinessInput {
  label: string
  type?: string | null
  transaction?: string | null
  price?: number | null
  currency?: string | null
  areaSqm?: number | null
  rooms?: number | null
  description?: string | null
  photoCount: number
  hasCover: boolean
  lat?: number | null
  lng?: number | null
  zone?: string | null
  yearBuilt?: number | null
  /**
   * Declared trust fields when the source carries them; null when it
   * does not (CSV import) — reported as unknown-to-complete, never
   * treated as declared.
   */
  trust: {
    responsibleName?: string | null
    commissionDeclared?: boolean
    energyClass?: string | null
    cadastreStatus?: string | null
    documentsStatus?: string | null
  } | null
}

export interface ListingReadinessWarning {
  id: string
  message: string
}

export interface ListingReadiness {
  label: string
  verdict: 'ready' | 'review'
  warnings: ListingReadinessWarning[]
}

function normalizeZone(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
}

const KNOWN_ZONES = new Set(ZONES.map(normalizeZone))

export function assessListingReadiness(input: ListingReadinessInput): ListingReadiness {
  const warnings: ListingReadinessWarning[] = []
  const warn = (id: string, message: string) => warnings.push({ id, message })
  const isLand = normalizeZone(input.type ?? '') === 'teren'

  // Photos: referenced by URL on import; count is all we can verify.
  if (input.photoCount === 0 && !input.hasCover) {
    warn('photos:none', 'Fără fotografii: anunțul se publică fără copertă și fără galerie.')
  } else if (input.photoCount < READINESS_MIN_PHOTOS) {
    warn('photos:few',
      `Doar ${input.photoCount} fotografii (recomandat cel puțin ${READINESS_MIN_PHOTOS}); verifică și calitatea lor — numărul e tot ce poate verifica poarta.`)
  }
  if (input.photoCount > PHOTO_MAX_COUNT) {
    warn('photos:many',
      `${input.photoCount} fotografii depășesc standardul de ${PHOTO_MAX_COUNT}; păstrează-le pe cele mai bune.`)
  }

  // Price sanity: EUR digit/currency heuristics only.
  const price = input.price ?? null
  const currency = (input.currency ?? '').toUpperCase()
  if (price !== null && price > 0 && currency === 'EUR') {
    if (input.transaction === 'VANZARE' && price < READINESS_SALE_MIN_EUR) {
      warn('price:sale-too-low',
        `Preț de vânzare ${price.toLocaleString('ro-RO')} € — verifică dacă nu e o chirie sau o cifră lipsă (euristică, nu evaluare).`)
    }
    if (input.transaction === 'INCHIRIERE' && price > READINESS_RENT_MAX_EUR) {
      warn('price:rent-too-high',
        `Chirie ${price.toLocaleString('ro-RO')} €/lună — verifică dacă nu e un preț de vânzare (euristică, nu evaluare).`)
    }
    if (input.areaSqm && input.areaSqm > 0 && input.transaction === 'VANZARE') {
      const perSqm = price / input.areaSqm
      if (perSqm < READINESS_PRICE_PER_SQM_MIN_EUR || perSqm > READINESS_PRICE_PER_SQM_MAX_EUR) {
        warn('price:per-sqm-outlier',
          `${Math.round(perSqm).toLocaleString('ro-RO')} €/m² iese din intervalul de control — verifică prețul și suprafața (euristică, nu evaluare).`)
      }
    }
  }

  // Text / details completeness.
  const description = (input.description ?? '').trim()
  if (description.length < READINESS_MIN_DESCRIPTION_CHARS) {
    warn('description:short',
      `Descriere scurtă (${description.length} caractere); cumpărătorii/chiriașii decid pe detalii verificabile.`)
  }
  if (!isLand && (input.rooms === null || input.rooms === undefined || input.rooms <= 0)) {
    warn('details:rooms-missing', 'Numărul de camere lipsește.')
  }
  if (!isLand && !input.yearBuilt) {
    warn('details:year-missing', 'Anul construcției lipsește (declarat, nu verificat).')
  }

  // Location.
  if (input.lat === null || input.lat === undefined || input.lng === null || input.lng === undefined) {
    warn('location:no-pin', 'Fără pin pe hartă: nu apare în căutarea pe hartă și în timpul de navetă.')
  }
  if (input.zone && !KNOWN_ZONES.has(normalizeZone(input.zone))) {
    warn('location:unknown-zone',
      `Zona „${input.zone}” nu e în lista standard; rămâne exact așa cum e scrisă și nu intră în paginile de zonă.`)
  }

  // Trust: unknown on import, field-by-field when carried.
  if (input.trust === null) {
    warn('trust:not-carried',
      'Câmpurile de încredere (responsabil, comision, clasă energetică, cadastru, documente) nu vin prin import; completează-le după publicare, altfel anunțul rămâne „necompletat”.')
  } else {
    const missing: string[] = []
    if (!input.trust.responsibleName?.trim()) missing.push('responsabil')
    if (!input.trust.commissionDeclared) missing.push('comision')
    if (!input.trust.energyClass) missing.push('clasă energetică')
    if (!input.trust.cadastreStatus) missing.push('cadastru')
    if (!input.trust.documentsStatus) missing.push('documente')
    if (missing.length > 0) {
      warn('trust:incomplete', `Încredere declarată incompletă: lipsește ${missing.join(', ')}.`)
    }
  }

  return {
    label: input.label,
    verdict: warnings.length === 0 ? 'ready' : 'review',
    warnings,
  }
}

/** Adapter: an import draft carries no trust fields (stated, not hidden). */
export function readinessInputFromDraft(draft: ListingImportDraft): ListingReadinessInput {
  return {
    label: draft.title,
    type: draft.type,
    transaction: draft.transaction,
    price: draft.price,
    currency: draft.currency,
    areaSqm: draft.areaSqm,
    rooms: draft.rooms,
    description: draft.description,
    photoCount: draft.galleryUrls.length,
    hasCover: Boolean(draft.coverUrl),
    lat: draft.lat,
    lng: draft.lng,
    zone: draft.zone,
    yearBuilt: draft.yearBuilt,
    trust: null,
  }
}

export interface ImportReadinessReport {
  /** Per valid row, keyed by rowNumber. Invalid/duplicate rows are not assessed. */
  byRow: Map<number, ListingReadiness>
  assessed: number
  ready: number
  review: number
  /** Warning counts by id across assessed rows, most frequent first. */
  warningCounts: Array<{ id: string; count: number }>
}

/**
 * Dry-run quality gate over an import preview. Pure: creates nothing,
 * changes no row status — the panel shows it next to the existing
 * errors/warnings so the operator fixes the file before confirming.
 */
export function assessImportPreview(preview: ListingImportPreview): ImportReadinessReport {
  const byRow = new Map<number, ListingReadiness>()
  const counts = new Map<string, number>()
  let ready = 0
  for (const row of preview.rows) {
    if (row.status !== 'valid' || !row.draft) continue
    const readiness = assessListingReadiness(readinessInputFromDraft(row.draft))
    byRow.set(row.rowNumber, readiness)
    if (readiness.verdict === 'ready') ready += 1
    for (const warning of readiness.warnings) {
      counts.set(warning.id, (counts.get(warning.id) ?? 0) + 1)
    }
  }
  return {
    byRow,
    assessed: byRow.size,
    ready,
    review: byRow.size - ready,
    warningCounts: [...counts.entries()]
      .map(([id, count]) => ({ id, count }))
      .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)),
  }
}
