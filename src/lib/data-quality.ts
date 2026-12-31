/**
 * Admin data-quality queues (Phase 17): possible duplicates, stale
 * published listings, and missing declared-trust fields.
 *
 * Honesty rules:
 * - Duplicate detection is deterministic and transparent: every queued
 *   pair lists the exact signals and points behind its score. Nothing
 *   is merged, deleted, or unpublished automatically — a human decides.
 * - All queues run over a bounded scan (the admin dashboard loads the
 *   most recent rows). Counts are "within the scan", never presented
 *   as whole-database totals, and truncation is reported.
 * - Suspected demo/seed rows are separated from the real queues and
 *   counted on their own, so demo data never inflates the work list.
 * - Dismissing a duplicate pair as a false positive is browser-local
 *   (there is no dismissal table; adding another unapplied migration
 *   for an advisory queue was not worth it). The UI labels it as such.
 *   A dismissal carries a fingerprint of the pair, so if either
 *   listing is edited or the score changes, the pair resurfaces.
 */

import { isSuspectedDemo } from './demo-detection'
import {
  canonicalPhotoIdentity,
  comparePhotoFingerprints,
  duplicateClusters,
  galleryUrlList,
  photoFingerprintCoverage,
  type DuplicateCluster,
  type PhotoFingerprintCoverage,
} from './duplicate-depth'

export const DQ_SCAN_LIMIT = 200
export const DUPLICATE_MIN_SCORE = 50
export const DUPLICATE_STRONG_SCORE = 75
export const STALE_MIN_PUBLISHED_DAYS = 60
export const STALE_DEMAND_WINDOW_DAYS = 45
export const DATA_QUALITY_DISMISSALS_KEY = 'hqs_admin_duplicate_dismissals_v1'
export const MAX_DISMISSALS = 500

const OPERATIONAL_STATUSES = new Set(['DRAFT', 'PUBLISHED'])
const DAY_MS = 86_400_000

export interface DataQualityProperty {
  id: string
  title: string
  slug: string
  description?: string | null
  status: string
  price: number | string | null
  currency: string | null
  type: string | null
  transaction_type?: string | null
  area_sqm: number | string | null
  rooms?: number | string | null
  floor?: number | string | null
  address: string | null
  city?: string | null
  zone?: string | null
  lat: number | string | null
  lng: number | string | null
  cover_image_url: string | null
  gallery_urls: string[] | string | null
  owner_id?: string | null
  agent_id?: string | null
  published_at?: string | null
  created_at: string
  updated_at: string
  // Declared trust columns (absent pre-migration).
  responsible_name?: string | null
  commission_type?: string | null
  commission_percent?: number | string | null
  commission_amount?: number | string | null
  monthly_costs?: number | string | null
  energy_class?: string | null
  cadastre_status?: string | null
  cadastral_number?: string | null
  documents_status?: string | null
  // Rental terms (Phase 21, absent pre-migration).
  rental_deposit_amount?: number | string | null
  rental_lease_term_months?: number | string | null
  rental_utilities_status?: string | null
  trust_verification_status?: string | null
  // Exact blur-placeholder fingerprints (Phase 62), computed server-side
  // by the admin dashboard route; absent pre-migration / unprocessed.
  gallery_blur_fingerprints?: (string | null)[] | null
}

export interface DataQualityLead {
  property_id: string | null
  created_at: string
}

export interface DataQualityAppointment {
  property_id?: string | null
  requested_at?: string | null
  start_at?: string | null
}

/* ------------------------------------------------------------------ */
/* Normalization helpers                                               */
/* ------------------------------------------------------------------ */

export function normalizeText(value: string | null | undefined): string {
  if (!value) return ''
  return value
    .toLocaleLowerCase('ro-RO')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

const ADDRESS_ABBREVIATIONS: Record<string, string> = {
  str: 'strada',
  bd: 'bulevardul',
  bld: 'bulevardul',
  sos: 'soseaua',
  ale: 'aleea',
  cal: 'calea',
  nr: 'numarul',
  bl: 'bloc',
  sc: 'scara',
  et: 'etaj',
  ap: 'apartament',
}

export function normalizeAddress(value: string | null | undefined): string {
  const tokens = normalizeText(value).split(' ').filter(Boolean)
  return tokens.map((token) => ADDRESS_ABBREVIATIONS[token] ?? token).join(' ')
}

function tokenSet(value: string): Set<string> {
  // Keep short numeric tokens: street/apartment numbers distinguish units.
  return new Set(
    value.split(' ').filter((token) => token.length >= 2 || /^\d+$/.test(token)),
  )
}

export function tokenJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let intersection = 0
  for (const token of a) if (b.has(token)) intersection += 1
  return intersection / (a.size + b.size - intersection)
}

export function titleSimilarity(a: string, b: string): number {
  return tokenJaccard(tokenSet(normalizeText(a)), tokenSet(normalizeText(b)))
}

function asNumber(value: number | string | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim().replace(',', '.'))
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function validCoords(row: DataQualityProperty): { lat: number; lng: number } | null {
  const lat = asNumber(row.lat)
  const lng = asNumber(row.lng)
  if (lat === null || lng === null) return null
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  if (lat === 0 && lng === 0) return null
  return { lat, lng }
}

export function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const radius = 6_371_000
  const toRad = (degrees: number) => (degrees * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Photo identity (Phase 62): canonical URL identity — query stripped,
 * Supabase Storage public/render/signed variants of one object unified,
 * path case preserved. NOT a perceptual hash; see duplicate-depth.ts.
 */
export function normalizePhotoUrl(value: string): string | null {
  return canonicalPhotoIdentity(value)
}

export function photoUrlSet(row: DataQualityProperty): Set<string> {
  const set = new Set<string>()
  if (row.cover_image_url) {
    const identity = canonicalPhotoIdentity(row.cover_image_url)
    if (identity) set.add(identity)
  }
  for (const url of galleryUrlList(row)) {
    const identity = canonicalPhotoIdentity(url)
    if (identity) set.add(identity)
  }
  return set
}

function relativeDiff(a: number, b: number): number {
  const base = Math.max(Math.abs(a), Math.abs(b))
  return base === 0 ? 0 : Math.abs(a - b) / base
}

/* ------------------------------------------------------------------ */
/* Duplicate detection                                                 */
/* ------------------------------------------------------------------ */

export interface DuplicateSignal {
  id: 'cadastral' | 'address' | 'coords' | 'photos' | 'blur-fingerprint' | 'price' | 'area' | 'title'
  label: string
  points: number
  detail: string
}

export interface DuplicatePair {
  key: string
  aId: string
  bId: string
  score: number
  band: 'strong' | 'possible'
  signals: DuplicateSignal[]
  /** Score + both updated_at stamps; a dismissal only hides this exact state. */
  fingerprint: string
  demoSuspected: boolean
}

export function pairKey(aId: string, bId: string): string {
  return [aId, bId].sort().join('::')
}

/**
 * Transparent scoring, max 100 (capped). Weights:
 * cadastral 35 · address 30/15 · coords 20/10 · photos 20/15 ·
 * exact blur fingerprint 20/15 · price 15/8 · area 10/5 · title 10/5.
 * A pair queues at >= 50 points from at least two signal categories,
 * so one shared trait (e.g. same building address) never queues alone.
 */
export function scoreDuplicatePair(
  a: DataQualityProperty,
  b: DataQualityProperty,
): { score: number; signals: DuplicateSignal[] } {
  const signals: DuplicateSignal[] = []

  const cadastralA = normalizeText(a.cadastral_number)
  const cadastralB = normalizeText(b.cadastral_number)
  if (cadastralA && cadastralA === cadastralB) {
    signals.push({
      id: 'cadastral',
      label: 'Același număr cadastral',
      points: 35,
      detail: `Numărul cadastral declarat este identic (${a.cadastral_number}).`,
    })
  }

  const addressA = normalizeAddress(a.address)
  const addressB = normalizeAddress(b.address)
  if (addressA.length >= 8 && addressB.length >= 8) {
    if (addressA === addressB) {
      signals.push({
        id: 'address',
        label: 'Aceeași adresă',
        points: 30,
        detail: `Adresele coincid după normalizare: „${a.address}”.`,
      })
    } else {
      const similarity = tokenJaccard(tokenSet(addressA), tokenSet(addressB))
      if (similarity >= 0.8) {
        signals.push({
          id: 'address',
          label: 'Adrese foarte asemănătoare',
          points: 15,
          detail: `Adresele au ${Math.round(similarity * 100)}% cuvinte comune.`,
        })
      }
    }
  }

  const coordsA = validCoords(a)
  const coordsB = validCoords(b)
  if (coordsA && coordsB) {
    const meters = haversineMeters(coordsA, coordsB)
    if (meters <= 25) {
      signals.push({
        id: 'coords',
        label: 'Același pin pe hartă',
        points: 20,
        detail: `Pinurile sunt la ${Math.round(meters)} m unul de altul (≤ 25 m).`,
      })
    } else if (meters <= 100) {
      signals.push({
        id: 'coords',
        label: 'Pinuri apropiate',
        points: 10,
        detail: `Pinurile sunt la ${Math.round(meters)} m unul de altul (≤ 100 m).`,
      })
    }
  }

  const photosA = photoUrlSet(a)
  const photosB = photoUrlSet(b)
  const sharedPhotos = [...photosA].filter((url) => photosB.has(url)).length
  if (sharedPhotos > 0) {
    const smaller = Math.min(photosA.size, photosB.size)
    const strong = sharedPhotos >= 3 || (smaller > 0 && sharedPhotos / smaller >= 0.5)
    const identicalSet = photosA.size === photosB.size && sharedPhotos === photosA.size
    signals.push({
      id: 'photos',
      label: identicalSet ? 'Galerie identică (URL canonic)' : 'Fotografii comune',
      points: strong ? 20 : 15,
      detail:
        `${sharedPhotos} ${sharedPhotos === 1 ? 'fotografie comună' : 'fotografii comune'} ` +
        `după URL canonic (n=${photosA.size} vs n=${photosB.size}; variantele public/render/semnat ` +
        'ale aceluiași obiect din stocare contează ca una). Nu este hash perceptual: aceeași ' +
        'fotografie reîncărcată cu alt URL nu este detectată.',
    })
  }

  // Exact blur-placeholder fingerprint match (Phase 62): the stored
  // 16px placeholder was generated from the actual pixels at upload,
  // so an exact hash match is pixel-derived evidence — but only exact:
  // a re-encode that changes the placeholder will not match.
  const photoComparison = comparePhotoFingerprints(a, b)
  if (photoComparison.sharedBlurFingerprints > 0) {
    signals.push({
      id: 'blur-fingerprint',
      label: 'Miniaturi blur identice exact',
      points: photoComparison.identicalBlurSet ? 20 : 15,
      detail:
        `${photoComparison.sharedBlurFingerprints} miniaturi blur generate la încărcare sunt ` +
        `identice exact (amprentă calculată din miniatura stocată, n=${photoComparison.a.blurCount} ` +
        `vs n=${photoComparison.b.blurCount}). Nu este hash perceptual: reîncărcarea cu altă ` +
        'miniatură nu ar fi detectată.',
    })
  }

  const priceA = asNumber(a.price)
  const priceB = asNumber(b.price)
  const currencyA = (a.currency ?? '').trim().toUpperCase()
  const currencyB = (b.currency ?? '').trim().toUpperCase()
  if (priceA !== null && priceB !== null && priceA > 0 && priceB > 0 && currencyA && currencyA === currencyB) {
    if (priceA === priceB) {
      signals.push({
        id: 'price',
        label: 'Același preț',
        points: 15,
        detail: `Preț identic: ${priceA} ${currencyA}.`,
      })
    } else if (relativeDiff(priceA, priceB) <= 0.02) {
      signals.push({
        id: 'price',
        label: 'Prețuri aproape egale',
        points: 8,
        detail: `Prețurile diferă cu cel mult 2% (${priceA} vs ${priceB} ${currencyA}).`,
      })
    }
  }

  const areaA = asNumber(a.area_sqm)
  const areaB = asNumber(b.area_sqm)
  if (areaA !== null && areaB !== null && areaA > 0 && areaB > 0) {
    const diff = relativeDiff(areaA, areaB)
    if (diff <= 0.02) {
      signals.push({
        id: 'area',
        label: 'Aceeași suprafață',
        points: 10,
        detail: `Suprafețe egale sau la ≤ 2% (${areaA} vs ${areaB} m²).`,
      })
    } else if (diff <= 0.05) {
      signals.push({
        id: 'area',
        label: 'Suprafețe apropiate',
        points: 5,
        detail: `Suprafețele diferă cu cel mult 5% (${areaA} vs ${areaB} m²).`,
      })
    }
  }

  const titleSim = titleSimilarity(a.title, b.title)
  if (titleSim >= 0.8) {
    signals.push({
      id: 'title',
      label: 'Titluri aproape identice',
      points: 10,
      detail: `Titlurile au ${Math.round(titleSim * 100)}% cuvinte comune.`,
    })
  } else if (titleSim >= 0.6) {
    signals.push({
      id: 'title',
      label: 'Titluri asemănătoare',
      points: 5,
      detail: `Titlurile au ${Math.round(titleSim * 100)}% cuvinte comune.`,
    })
  }

  const score = Math.min(100, signals.reduce((total, signal) => total + signal.points, 0))
  return { score, signals }
}

export interface DuplicateScan {
  pairs: DuplicatePair[]
  demoPairs: DuplicatePair[]
  scanned: number
  scanLimit: number
  truncated: boolean
  pairsConsidered: number
}

export function findDuplicatePairs(
  properties: readonly DataQualityProperty[],
  options: { scanLimit?: number; minScore?: number } = {},
): DuplicateScan {
  const scanLimit = options.scanLimit ?? DQ_SCAN_LIMIT
  const minScore = options.minScore ?? DUPLICATE_MIN_SCORE
  const operational = properties.filter((row) => OPERATIONAL_STATUSES.has(row.status))
  const scannedRows = operational.slice(0, scanLimit)
  const pairs: DuplicatePair[] = []
  const demoPairs: DuplicatePair[] = []
  let pairsConsidered = 0

  for (let i = 0; i < scannedRows.length; i += 1) {
    for (let j = i + 1; j < scannedRows.length; j += 1) {
      const a = scannedRows[i]
      const b = scannedRows[j]
      if (!a || !b || a.id === b.id) continue
      pairsConsidered += 1
      const { score, signals } = scoreDuplicatePair(a, b)
      if (score < minScore || signals.length < 2) continue
      const pair: DuplicatePair = {
        key: pairKey(a.id, b.id),
        aId: a.id,
        bId: b.id,
        score,
        band: score >= DUPLICATE_STRONG_SCORE ? 'strong' : 'possible',
        signals,
        fingerprint: `${score}|${a.updated_at}|${b.updated_at}`,
        demoSuspected: isSuspectedDemo(a) || isSuspectedDemo(b),
      }
      if (pair.demoSuspected) demoPairs.push(pair)
      else pairs.push(pair)
    }
  }

  const byScore = (x: DuplicatePair, y: DuplicatePair) =>
    y.score - x.score || x.key.localeCompare(y.key)
  pairs.sort(byScore)
  demoPairs.sort(byScore)

  return {
    pairs,
    demoPairs,
    scanned: scannedRows.length,
    scanLimit,
    truncated: operational.length > scanLimit,
    pairsConsidered,
  }
}

/* ------------------------------------------------------------------ */
/* Browser-local dismissals                                            */
/* ------------------------------------------------------------------ */

export interface DuplicateDismissal {
  key: string
  fingerprint: string
  dismissedAt: string
}

export function parseDismissals(raw: string | null | undefined): DuplicateDismissal[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    const result: DuplicateDismissal[] = []
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const record = item as Record<string, unknown>
      const key = typeof record.key === 'string' ? record.key : ''
      const fingerprint = typeof record.fingerprint === 'string' ? record.fingerprint : ''
      const dismissedAt = typeof record.dismissedAt === 'string' ? record.dismissedAt : ''
      if (!key || !fingerprint || seen.has(key)) continue
      seen.add(key)
      result.push({ key, fingerprint, dismissedAt })
      if (result.length >= MAX_DISMISSALS) break
    }
    return result
  } catch {
    return []
  }
}

export function serializeDismissals(dismissals: readonly DuplicateDismissal[]): string {
  return JSON.stringify(dismissals.slice(0, MAX_DISMISSALS))
}

export function applyDismissals(
  pairs: readonly DuplicatePair[],
  dismissals: readonly DuplicateDismissal[],
): { visible: DuplicatePair[]; dismissed: DuplicatePair[] } {
  const byKey = new Map(dismissals.map((item) => [item.key, item.fingerprint]))
  const visible: DuplicatePair[] = []
  const dismissed: DuplicatePair[] = []
  for (const pair of pairs) {
    // A changed fingerprint (edit or score change) resurfaces the pair.
    if (byKey.get(pair.key) === pair.fingerprint) dismissed.push(pair)
    else visible.push(pair)
  }
  return { visible, dismissed }
}

export function addDismissal(
  dismissals: readonly DuplicateDismissal[],
  pair: DuplicatePair,
  now: Date,
): DuplicateDismissal[] {
  const next = dismissals.filter((item) => item.key !== pair.key)
  next.unshift({ key: pair.key, fingerprint: pair.fingerprint, dismissedAt: now.toISOString() })
  return next.slice(0, MAX_DISMISSALS)
}

/* ------------------------------------------------------------------ */
/* Missing declared-trust fields                                       */
/* ------------------------------------------------------------------ */

export interface TrustCompletenessGroup {
  id: 'responsible' | 'commission' | 'monthlyCosts' | 'energy' | 'cadastre' | 'documents' | 'rentalDeposit' | 'rentalTerms'
  label: string
  present: boolean
}

export interface TrustCompleteness {
  groups: TrustCompletenessGroup[]
  present: number
  total: number
  percent: number
  missingLabels: string[]
  verificationStatus: string
}

export function trustCompleteness(row: DataQualityProperty): TrustCompleteness {
  const commissionType = (row.commission_type ?? '').trim().toUpperCase()
  const commissionPresent =
    commissionType === 'NONE' ||
    (commissionType === 'PERCENT' && (asNumber(row.commission_percent) ?? 0) > 0) ||
    (commissionType === 'FIXED' && (asNumber(row.commission_amount) ?? 0) > 0)
  const monthlyCosts = asNumber(row.monthly_costs)

  const groups: TrustCompletenessGroup[] = [
    { id: 'responsible', label: 'Persoană responsabilă', present: Boolean(row.responsible_name?.trim()) },
    { id: 'commission', label: 'Comision', present: commissionPresent },
    { id: 'monthlyCosts', label: 'Costuri lunare', present: monthlyCosts !== null && monthlyCosts >= 0 },
    { id: 'energy', label: 'Clasă energetică', present: Boolean(row.energy_class?.trim()) },
    {
      id: 'cadastre',
      label: 'Cadastru',
      present: Boolean(row.cadastre_status?.trim() || row.cadastral_number?.trim()),
    },
    { id: 'documents', label: 'Starea documentelor', present: Boolean(row.documents_status?.trim()) },
  ]
  // Rental listings are also scored on their declared rental terms
  // (Phase 21); sale listings are not penalized for rental fields.
  const transaction = (row.transaction_type ?? '').trim().toUpperCase()
  if (transaction === 'INCHIRIERE' || transaction === 'RENT') {
    groups.push(
      {
        id: 'rentalDeposit',
        label: 'Garanție închiriere',
        present: asNumber(row.rental_deposit_amount) !== null,
      },
      {
        id: 'rentalTerms',
        label: 'Condiții închiriere (durată / utilități)',
        present: asNumber(row.rental_lease_term_months) !== null
          || Boolean(row.rental_utilities_status?.trim()),
      },
    )
  }
  const present = groups.filter((group) => group.present).length
  return {
    groups,
    present,
    total: groups.length,
    percent: Math.round((present / groups.length) * 100),
    missingLabels: groups.filter((group) => !group.present).map((group) => group.label),
    verificationStatus: (row.trust_verification_status ?? 'UNVERIFIED').trim().toUpperCase() || 'UNVERIFIED',
  }
}

export interface MissingTrustItem {
  propertyId: string
  completeness: TrustCompleteness
  demoSuspected: boolean
}

export interface MissingTrustQueue {
  items: MissingTrustItem[]
  demoItems: MissingTrustItem[]
  completeCount: number
  scanned: number
  bands: { none: number; low: number; partial: number; complete: number }
}

export function missingTrustQueue(
  properties: readonly DataQualityProperty[],
  options: { scanLimit?: number } = {},
): MissingTrustQueue {
  const scanLimit = options.scanLimit ?? DQ_SCAN_LIMIT
  const operational = properties
    .filter((row) => OPERATIONAL_STATUSES.has(row.status))
    .slice(0, scanLimit)
  const items: MissingTrustItem[] = []
  const demoItems: MissingTrustItem[] = []
  const bands = { none: 0, low: 0, partial: 0, complete: 0 }
  let completeCount = 0

  for (const row of operational) {
    const completeness = trustCompleteness(row)
    const demoSuspected = isSuspectedDemo(row)
    if (!demoSuspected) {
      if (completeness.percent === 0) bands.none += 1
      else if (completeness.percent < 50) bands.low += 1
      else if (completeness.percent < 100) bands.partial += 1
      else bands.complete += 1
    }
    if (completeness.percent >= 100) {
      if (!demoSuspected) completeCount += 1
      continue
    }
    const item: MissingTrustItem = { propertyId: row.id, completeness, demoSuspected }
    if (demoSuspected) demoItems.push(item)
    else items.push(item)
  }

  const statusRank = (id: string) =>
    operational.find((row) => row.id === id)?.status === 'PUBLISHED' ? 0 : 1
  const byCompleteness = (x: MissingTrustItem, y: MissingTrustItem) =>
    x.completeness.percent - y.completeness.percent ||
    statusRank(x.propertyId) - statusRank(y.propertyId) ||
    x.propertyId.localeCompare(y.propertyId)
  items.sort(byCompleteness)
  demoItems.sort(byCompleteness)

  return { items, demoItems, completeCount, scanned: operational.length, bands }
}

/* ------------------------------------------------------------------ */
/* Stale published listings                                            */
/* ------------------------------------------------------------------ */

export interface StaleItem {
  propertyId: string
  publishedAgeDays: number
  ageBasis: 'published_at' | 'created_at'
  /** Most recent inquiry/viewing inside the loaded scan; null = none seen. */
  lastDemandAt: string | null
  daysSinceDemand: number | null
  inquiriesInWindow: number
  viewingsInWindow: number
  demoSuspected: boolean
}

export interface StaleQueue {
  items: StaleItem[]
  demoItems: StaleItem[]
  publishedScanned: number
  invalidDateCount: number
  minPublishedDays: number
  demandWindowDays: number
  demandScan: {
    leads: number
    appointments: number
    leadsTruncated: boolean
    appointmentsTruncated: boolean
  }
}

function parseTime(value: string | null | undefined): number | null {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

/**
 * Stale = published for at least `minPublishedDays` and no inquiry
 * (lead) or viewing request for the property inside the last
 * `demandWindowDays`, within the loaded leads/appointments scan.
 * Viewing requests count as demand regardless of their later status.
 */
export function staleQueue(
  properties: readonly DataQualityProperty[],
  leads: readonly DataQualityLead[],
  appointments: readonly DataQualityAppointment[],
  now: Date,
  options: {
    scanLimit?: number
    minPublishedDays?: number
    demandWindowDays?: number
    leadScanLimit?: number
    appointmentScanLimit?: number
  } = {},
): StaleQueue {
  const scanLimit = options.scanLimit ?? DQ_SCAN_LIMIT
  const minPublishedDays = options.minPublishedDays ?? STALE_MIN_PUBLISHED_DAYS
  const demandWindowDays = options.demandWindowDays ?? STALE_DEMAND_WINDOW_DAYS
  const nowMs = now.getTime()
  const windowStart = nowMs - demandWindowDays * DAY_MS

  const demandByProperty = new Map<
    string,
    { lastAt: number | null; inquiriesInWindow: number; viewingsInWindow: number }
  >()
  const recordDemand = (propertyId: string | null | undefined, at: number | null, kind: 'inquiry' | 'viewing') => {
    if (!propertyId || at === null || at > nowMs + DAY_MS) return
    const entry = demandByProperty.get(propertyId) ?? {
      lastAt: null,
      inquiriesInWindow: 0,
      viewingsInWindow: 0,
    }
    if (entry.lastAt === null || at > entry.lastAt) entry.lastAt = at
    if (at >= windowStart) {
      if (kind === 'inquiry') entry.inquiriesInWindow += 1
      else entry.viewingsInWindow += 1
    }
    demandByProperty.set(propertyId, entry)
  }
  for (const lead of leads) recordDemand(lead.property_id, parseTime(lead.created_at), 'inquiry')
  for (const appointment of appointments) {
    recordDemand(
      appointment.property_id,
      parseTime(appointment.requested_at) ?? parseTime(appointment.start_at),
      'viewing',
    )
  }

  const published = properties.filter((row) => row.status === 'PUBLISHED').slice(0, scanLimit)
  const items: StaleItem[] = []
  const demoItems: StaleItem[] = []
  let invalidDateCount = 0

  for (const row of published) {
    const publishedAt = parseTime(row.published_at)
    const createdAt = parseTime(row.created_at)
    const basisTime = publishedAt ?? createdAt
    if (basisTime === null) {
      invalidDateCount += 1
      continue
    }
    const publishedAgeDays = Math.floor((nowMs - basisTime) / DAY_MS)
    if (publishedAgeDays < minPublishedDays) continue
    const demand = demandByProperty.get(row.id)
    const inquiriesInWindow = demand?.inquiriesInWindow ?? 0
    const viewingsInWindow = demand?.viewingsInWindow ?? 0
    if (inquiriesInWindow + viewingsInWindow > 0) continue
    const lastDemandAt = demand?.lastAt ?? null
    const item: StaleItem = {
      propertyId: row.id,
      publishedAgeDays,
      ageBasis: publishedAt !== null ? 'published_at' : 'created_at',
      lastDemandAt: lastDemandAt !== null ? new Date(lastDemandAt).toISOString() : null,
      daysSinceDemand:
        lastDemandAt !== null ? Math.floor((nowMs - lastDemandAt) / DAY_MS) : null,
      inquiriesInWindow,
      viewingsInWindow,
      demoSuspected: isSuspectedDemo(row),
    }
    if (item.demoSuspected) demoItems.push(item)
    else items.push(item)
  }

  const byAge = (x: StaleItem, y: StaleItem) =>
    y.publishedAgeDays - x.publishedAgeDays || x.propertyId.localeCompare(y.propertyId)
  items.sort(byAge)
  demoItems.sort(byAge)

  return {
    items,
    demoItems,
    publishedScanned: published.length,
    invalidDateCount,
    minPublishedDays,
    demandWindowDays,
    demandScan: {
      leads: leads.length,
      appointments: appointments.length,
      leadsTruncated: leads.length >= (options.leadScanLimit ?? DQ_SCAN_LIMIT),
      appointmentsTruncated:
        appointments.length >= (options.appointmentScanLimit ?? DQ_SCAN_LIMIT),
    },
  }
}

/* ------------------------------------------------------------------ */
/* Combined report                                                     */
/* ------------------------------------------------------------------ */

export interface DataQualityReport {
  duplicates: DuplicateScan
  /** Clusters of 3+ listings among queued pairs (Phase 62). */
  duplicateClusters: DuplicateCluster[]
  /** Photo-fingerprint coverage over scanned non-demo operational rows. */
  photoCoverage: PhotoFingerprintCoverage
  /** Same coverage for suspected-demo rows, kept separate. */
  demoPhotoCoverage: PhotoFingerprintCoverage
  stale: StaleQueue
  missingTrust: MissingTrustQueue
  /** Operational rows in the scan that look like demo/seed data. */
  demoSuspectedCount: number
  counts: {
    duplicatePairs: number
    strongDuplicatePairs: number
    stale: number
    missingTrust: number
  }
}

export function buildDataQualityReport(
  properties: readonly DataQualityProperty[],
  leads: readonly DataQualityLead[],
  appointments: readonly DataQualityAppointment[],
  now: Date,
): DataQualityReport {
  const duplicates = findDuplicatePairs(properties)
  const stale = staleQueue(properties, leads, appointments, now)
  const missingTrust = missingTrustQueue(properties)
  const scannedOperational = properties
    .filter((row) => OPERATIONAL_STATUSES.has(row.status))
    .slice(0, DQ_SCAN_LIMIT)
  const demoSuspectedCount = scannedOperational.filter((row) => isSuspectedDemo(row)).length
  return {
    duplicates,
    duplicateClusters: duplicateClusters(duplicates.pairs),
    photoCoverage: photoFingerprintCoverage(
      scannedOperational.filter((row) => !isSuspectedDemo(row)),
    ),
    demoPhotoCoverage: photoFingerprintCoverage(
      scannedOperational.filter((row) => isSuspectedDemo(row)),
    ),
    stale,
    missingTrust,
    demoSuspectedCount,
    counts: {
      duplicatePairs: duplicates.pairs.length,
      strongDuplicatePairs: duplicates.pairs.filter((pair) => pair.band === 'strong').length,
      stale: stale.items.length,
      missingTrust: missingTrust.items.length,
    },
  }
}
