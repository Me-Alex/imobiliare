import { LS_KEYS } from '@/lib/constants'
import { daysOnMarket, deriveTrustChecklist, priceContext } from '@/lib/listing-trust'
import { restorePriceRange } from '@/lib/property-price-range'
import type { Property, SavedSearch } from '@/lib/types'
import { computeZoneEvidence, normalizeZoneName } from '@/lib/zone-evidence'
import { isValidPolygon, isWithinPolygon } from '@/lib/map-area'

/**
 * Shortlist intelligence (Phase 3 slice 4).
 *
 * Honesty rules, same as slices 2–3:
 * - Favorites themselves live in Supabase (`client_favorites`, ids only —
 *   no note/status/price columns). Notes, status and the price snapshot
 *   below are therefore **browser-local** and labelled as such in the UI.
 * - Saved searches are browser-local named catalog URLs. "New since last
 *   check" is computed on visit from a locally stored snapshot; nothing
 *   is emailed and no alert delivery is implied.
 * - Trade-off sentences are derived only from real listing fields plus
 *   the slice-2 zone median (demo excluded, sample size shown) and the
 *   slice-3 trust checklist. Demo listings are flagged, never ranked as
 *   evidence.
 */

// ─── Favorite meta (browser-local) ──────────────────────────────────────

export type ShortlistStatus = 'favorit' | 'de-vizitat' | 'vizitat' | 'respins'

export const SHORTLIST_STATUSES: { value: ShortlistStatus; label: string }[] = [
  { value: 'favorit', label: 'Favorit' },
  { value: 'de-vizitat', label: 'De vizitat' },
  { value: 'vizitat', label: 'Vizitat' },
  { value: 'respins', label: 'Respins' },
]

export function shortlistStatusLabel(status: ShortlistStatus): string {
  return SHORTLIST_STATUSES.find((s) => s.value === status)?.label ?? 'Favorit'
}

export interface FavoriteMeta {
  status: ShortlistStatus
  note: string
  /** Price when the favorite was saved from this browser; null = unknown
   *  (saved before snapshots existed, or from another device). */
  savedPrice: number | null
  savedCurrency: string | null
  savedAt: string | null
  updatedAt: string | null
}

export const DEFAULT_FAVORITE_META: FavoriteMeta = {
  status: 'favorit',
  note: '',
  savedPrice: null,
  savedCurrency: null,
  savedAt: null,
  updatedAt: null,
}

function isStatus(value: unknown): value is ShortlistStatus {
  return SHORTLIST_STATUSES.some((s) => s.value === value)
}

/** Migration-safe: any older/partial/corrupt shape becomes defaults. */
export function parseFavoriteMeta(value: unknown): FavoriteMeta {
  if (!value || typeof value !== 'object') return { ...DEFAULT_FAVORITE_META }
  const raw = value as Partial<FavoriteMeta>
  return {
    status: isStatus(raw.status) ? raw.status : 'favorit',
    note: typeof raw.note === 'string' ? raw.note.slice(0, 1000) : '',
    savedPrice:
      typeof raw.savedPrice === 'number' && Number.isFinite(raw.savedPrice) && raw.savedPrice > 0
        ? raw.savedPrice
        : null,
    savedCurrency: typeof raw.savedCurrency === 'string' && raw.savedCurrency ? raw.savedCurrency : null,
    savedAt: typeof raw.savedAt === 'string' && Number.isFinite(Date.parse(raw.savedAt)) ? raw.savedAt : null,
    updatedAt:
      typeof raw.updatedAt === 'string' && Number.isFinite(Date.parse(raw.updatedAt)) ? raw.updatedAt : null,
  }
}

export function parseFavoriteMetaMap(value: unknown): Record<string, FavoriteMeta> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: Record<string, FavoriteMeta> = {}
  for (const [id, meta] of Object.entries(value as Record<string, unknown>)) {
    if (id) result[id] = parseFavoriteMeta(meta)
  }
  return result
}

export const SHORTLIST_META_UPDATED = 'pm-shortlist-meta-updated'

export function readFavoriteMetaMap(): Record<string, FavoriteMeta> {
  try {
    const raw = window.localStorage.getItem(LS_KEYS.SHORTLIST_META)
    return raw ? parseFavoriteMetaMap(JSON.parse(raw)) : {}
  } catch {
    return {}
  }
}

export function updateFavoriteMeta(
  propertyId: string,
  patch: Partial<FavoriteMeta>,
  now: Date = new Date(),
): Record<string, FavoriteMeta> {
  const current = readFavoriteMetaMap()
  const next = {
    ...current,
    [propertyId]: parseFavoriteMeta({
      ...(current[propertyId] ?? DEFAULT_FAVORITE_META),
      ...patch,
      updatedAt: now.toISOString(),
    }),
  }
  try {
    window.localStorage.setItem(LS_KEYS.SHORTLIST_META, JSON.stringify(next))
    window.dispatchEvent(new Event(SHORTLIST_META_UPDATED))
  } catch {
    // Private browsing / full storage: meta simply does not persist.
  }
  return next
}

/** Record the price snapshot when a favorite is added from this browser. */
export function recordFavoriteSnapshot(property: Property, now: Date = new Date()): void {
  if (typeof window === 'undefined') return
  updateFavoriteMeta(
    property.id,
    { savedPrice: property.price, savedCurrency: property.currency || 'EUR', savedAt: now.toISOString() },
    now,
  )
}

export interface PriceChange {
  delta: number
  deltaPercent: number
  direction: 'down' | 'up' | 'same'
}

/** Null when the saved price is unknown or currencies differ — never guessed. */
export function priceChangeSinceSaved(meta: FavoriteMeta, property: Property): PriceChange | null {
  if (meta.savedPrice === null) return null
  if (meta.savedCurrency && property.currency && meta.savedCurrency !== property.currency) return null
  const delta = property.price - meta.savedPrice
  return {
    delta,
    deltaPercent: (delta / meta.savedPrice) * 100,
    direction: delta < 0 ? 'down' : delta > 0 ? 'up' : 'same',
  }
}

export type ShortlistSort = 'recent' | 'price-asc' | 'price-desc' | 'price-drop'

export function filterAndSortShortlist(
  properties: Property[],
  metaMap: Record<string, FavoriteMeta>,
  statusFilter: ShortlistStatus | 'toate',
  sort: ShortlistSort,
): Property[] {
  const metaOf = (p: Property) => metaMap[p.id] ?? DEFAULT_FAVORITE_META
  const filtered =
    statusFilter === 'toate' ? [...properties] : properties.filter((p) => metaOf(p).status === statusFilter)
  switch (sort) {
    case 'price-asc':
      return filtered.sort((a, b) => a.price - b.price)
    case 'price-desc':
      return filtered.sort((a, b) => b.price - a.price)
    case 'price-drop':
      return filtered.sort((a, b) => {
        const ca = priceChangeSinceSaved(metaOf(a), a)?.deltaPercent ?? Number.POSITIVE_INFINITY
        const cb = priceChangeSinceSaved(metaOf(b), b)?.deltaPercent ?? Number.POSITIVE_INFINITY
        return ca - cb
      })
    default:
      // Most recently saved first; unknown save dates keep input order last.
      return filtered
        .map((p, index) => ({ p, index, savedAt: metaOf(p).savedAt }))
        .sort((a, b) => {
          if (a.savedAt && b.savedAt) return b.savedAt.localeCompare(a.savedAt) || a.index - b.index
          if (a.savedAt) return -1
          if (b.savedAt) return 1
          return a.index - b.index
        })
        .map(({ p }) => p)
  }
}

// ─── Compare: rows, best-in-row, trade-off sentences ────────────────────

export interface CompareContext {
  /** €/m² vs zone median (slice 3), null without credible sample. */
  zoneDeltaPercent: number | null
  zoneMedianPricePerSqm: number | null
  zoneSample: number
  daysOnMarket: number | null
  trustCompleted: number
  trustTotal: number
  /** Last recorded price change (Phase 5 slice 2); nulls when none recorded. */
  priceLastChangeAt: string | null
  previousPrice: number | null
  previousCurrency: string | null
  priceChangePercent: number | null
}

/** Context per compared listing, computed from the full catalogue. */
export function buildCompareContexts(
  compared: Property[],
  catalogue: Property[],
  now: Date = new Date(),
): Record<string, CompareContext> {
  const evidenceByZone = new Map<string, ReturnType<typeof computeZoneEvidence>>()
  const contexts: Record<string, CompareContext> = {}
  for (const property of compared) {
    const zoneKey = normalizeZoneName(property.zone ?? '')
    if (!evidenceByZone.has(zoneKey)) {
      evidenceByZone.set(zoneKey, computeZoneEvidence(catalogue, property.zone ?? '', now))
    }
    const evidence = evidenceByZone.get(zoneKey)!
    const context = priceContext(property, evidence.medianPricePerSqm, evidence.saleSample)
    const checklist = deriveTrustChecklist(property)
    // The compared rows may come from the D1 legacy shape; the catalogue
    // entry (Supabase-merged) carries the recorded price-change summary.
    const catalogueEntry = catalogue.find((entry) => entry.id === property.id)
    const summarySource = property.priceLastChangeAt ? property : catalogueEntry
    contexts[property.id] = {
      zoneDeltaPercent: context?.deltaPercent ?? null,
      zoneMedianPricePerSqm: context?.zoneMedianPricePerSqm ?? null,
      zoneSample: evidence.saleSample,
      daysOnMarket: daysOnMarket(property.createdAt, now),
      trustCompleted: checklist.filter((item) => item.status !== 'necompletat').length,
      trustTotal: checklist.length,
      priceLastChangeAt: summarySource?.priceLastChangeAt ?? null,
      previousPrice: summarySource?.previousPrice ?? null,
      previousCurrency: summarySource?.previousCurrency ?? null,
      priceChangePercent: summarySource?.priceChangePercent ?? null,
    }
  }
  return contexts
}

const eur = (value: number) => `${Math.round(Math.abs(value)).toLocaleString('ro-RO')} €`
const num = (value: number) => value.toLocaleString('ro-RO', { maximumFractionDigits: 1 })

function shortName(property: Property): string {
  const zone = property.zone?.trim()
  return zone ? `${property.title} (${zone})` : property.title
}

/**
 * Plain-Romanian trade-off sentences from real fields only. Pairwise
 * against the cheapest listing, plus zone-median and trust context.
 * Returns [] for fewer than two listings.
 */
export function deriveTradeoffs(
  properties: Property[],
  contexts: Record<string, CompareContext>,
): string[] {
  if (properties.length < 2) return []
  const sentences: string[] = []
  const sorted = [...properties].sort((a, b) => a.price - b.price)
  const cheapest = sorted[0]
  if (!cheapest) return sentences

  for (const other of sorted.slice(1)) {
    const priceDiff = other.price - cheapest.price
    if (priceDiff <= 0) continue
    const parts: string[] = []
    const areaDiff = other.areaSqm - cheapest.areaSqm
    if (areaDiff !== 0) {
      parts.push(
        areaDiff > 0
          ? `are ${num(areaDiff)} m² mai mult`
          : `are ${num(-areaDiff)} m² mai puțin`,
      )
    }
    const roomsDiff = other.rooms - cheapest.rooms
    if (roomsDiff !== 0) {
      parts.push(
        roomsDiff > 0
          ? `${roomsDiff} ${roomsDiff === 1 ? 'cameră' : 'camere'} în plus`
          : `${-roomsDiff} ${roomsDiff === -1 ? 'cameră' : 'camere'} în minus`,
      )
    }
    if (other.yearBuilt && cheapest.yearBuilt && other.yearBuilt !== cheapest.yearBuilt) {
      parts.push(
        other.yearBuilt > cheapest.yearBuilt
          ? `bloc mai nou cu ${other.yearBuilt - cheapest.yearBuilt} ani`
          : `bloc mai vechi cu ${cheapest.yearBuilt - other.yearBuilt} ani`,
      )
    }
    sentences.push(
      parts.length > 0
        ? `${shortName(cheapest)} e mai ieftin cu ${eur(priceDiff)} decât ${shortName(other)}, dar ${shortName(other)} ${parts.join(', ')}.`
        : `${shortName(cheapest)} e mai ieftin cu ${eur(priceDiff)} decât ${shortName(other)}, la suprafață și camere egale.`,
    )
  }

  for (const property of properties) {
    const context = contexts[property.id]
    if (!context || context.zoneDeltaPercent === null || context.zoneMedianPricePerSqm === null) continue
    const delta = context.zoneDeltaPercent
    if (Math.abs(delta) < 1) {
      sentences.push(
        `${shortName(property)} e la nivelul medianei zonei (${eur(context.zoneMedianPricePerSqm)}/m², n=${context.zoneSample} anunțuri).`,
      )
    } else {
      sentences.push(
        `${shortName(property)} e cu ${num(Math.abs(delta))}% ${delta < 0 ? 'sub' : 'peste'} mediana zonei ${property.zone} (${eur(context.zoneMedianPricePerSqm)}/m², n=${context.zoneSample} anunțuri, fără demo).`,
      )
    }
  }

  const trust = properties
    .map((p) => ({ p, ctx: contexts[p.id] }))
    .filter((entry): entry is { p: Property; ctx: CompareContext } => Boolean(entry.ctx))
  if (trust.length >= 2) {
    const counts = trust.map((entry) => entry.ctx.trustCompleted)
    if (Math.max(...counts) !== Math.min(...counts)) {
      const best = trust.reduce((a, b) => (b.ctx.trustCompleted > a.ctx.trustCompleted ? b : a))
      sentences.push(
        `${shortName(best.p)} are cele mai multe date completate în anunț (${best.ctx.trustCompleted} din ${best.ctx.trustTotal} verificări); restul au mai multe câmpuri necompletate de întrebat agentul.`,
      )
    }
  }

  const days = properties
    .map((p) => ({ p, days: contexts[p.id]?.daysOnMarket ?? null }))
    .filter((entry): entry is { p: Property; days: number } => entry.days !== null)
  if (days.length >= 2) {
    const oldest = days.reduce((a, b) => (b.days > a.days ? b : a))
    const newest = days.reduce((a, b) => (b.days < a.days ? b : a))
    if (oldest.days - newest.days >= 30) {
      sentences.push(
        `${shortName(oldest.p)} e pe piață de ${oldest.days} zile, față de ${newest.days} zile pentru ${shortName(newest.p)} — vechimea poate însemna loc de negociere sau un motiv de întrebat.`,
      )
    }
  }

  return sentences
}

/** Unique best index per numeric row; ties highlight nothing (restrained). */
export function uniqueBestIndex(values: (number | null)[], mode: 'low' | 'high'): number | undefined {
  const present = values.filter((v): v is number => v !== null && Number.isFinite(v))
  if (present.length < 2) return undefined
  const best = mode === 'low' ? Math.min(...present) : Math.max(...present)
  const indices = values.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0)
  return indices.length === 1 ? indices[0] : undefined
}

export interface CompareRowData {
  key: string
  label: string
  values: string[]
  /** Raw values for best-in-row + differences-only; null = not applicable. */
  raw: (number | string | null)[]
  bestIndex?: number
}

const TYPE_LABELS: Record<string, string> = {
  APARTMENT: 'Apartament',
  HOUSE: 'Casă',
  VILLA: 'Vilă',
  LAND: 'Teren',
  COMMERCIAL: 'Comercial',
}

export function buildCompareRows(
  properties: Property[],
  contexts: Record<string, CompareContext>,
): CompareRowData[] {
  const perSqm = properties.map((p) =>
    p.pricePerSqm ?? (p.areaSqm > 0 ? Math.round(p.price / p.areaSqm) : null),
  )
  const rows: CompareRowData[] = [
    {
      key: 'price',
      label: 'Preț',
      values: properties.map((p) => eur(p.price) + (canonicalTransaction(p.transaction) === 'RENT' ? ' / lună' : '')),
      raw: properties.map((p) => p.price),
      bestIndex: uniqueBestIndex(properties.map((p) => p.price), 'low'),
    },
    {
      key: 'pricePerSqm',
      label: 'Preț/m²',
      values: perSqm.map((v) => (v ? `${eur(v)}/m²` : '—')),
      raw: perSqm,
      bestIndex: uniqueBestIndex(perSqm, 'low'),
    },
    {
      key: 'zoneDelta',
      label: 'Față de mediana zonei',
      values: properties.map((p) => {
        const ctx = contexts[p.id]
        if (!ctx || ctx.zoneDeltaPercent === null) {
          return p.isDemo ? 'Demo — exclus din statistici' : 'Mediana zonei indisponibilă'
        }
        const sign = ctx.zoneDeltaPercent > 0 ? '+' : ''
        return `${sign}${num(ctx.zoneDeltaPercent)}% (n=${ctx.zoneSample})`
      }),
      raw: properties.map((p) => contexts[p.id]?.zoneDeltaPercent ?? null),
      bestIndex: uniqueBestIndex(
        properties.map((p) => contexts[p.id]?.zoneDeltaPercent ?? null),
        'low',
      ),
    },
    {
      key: 'priceChange',
      label: 'Ultima modificare de preț înregistrată',
      values: properties.map((p) => {
        const ctx = contexts[p.id]
        const lastChangeAt = ctx?.priceLastChangeAt ?? p.priceLastChangeAt ?? null
        const previousPrice = ctx?.previousPrice ?? p.previousPrice ?? null
        const percent = ctx?.priceChangePercent ?? p.priceChangePercent ?? null
        if (p.isDemo) return 'Demo — fără istoric'
        if (!lastChangeAt || previousPrice === null) return '—'
        const date = new Date(lastChangeAt).toLocaleDateString('ro-RO', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
        const percentText =
          percent === null ? '' : ` (${percent > 0 ? '+' : ''}${num(percent)}%)`
        const previousCurrency = ctx?.previousCurrency ?? p.previousCurrency ?? p.currency
        const money = (value: number, currency: string) =>
          currency === 'EUR'
            ? eur(value)
            : `${Math.round(Math.abs(value)).toLocaleString('ro-RO')} ${currency}`
        return `${money(previousPrice, previousCurrency)} → ${money(p.price, p.currency)}${percentText}, ${date}`
      }),
      raw: properties.map(
        (p) => contexts[p.id]?.priceChangePercent ?? p.priceChangePercent ?? null,
      ),
    },
    {
      key: 'area',
      label: 'Suprafață',
      values: properties.map((p) => `${num(p.areaSqm)} m²`),
      raw: properties.map((p) => p.areaSqm),
      bestIndex: uniqueBestIndex(properties.map((p) => p.areaSqm), 'high'),
    },
    {
      key: 'rooms',
      label: 'Camere',
      values: properties.map((p) => String(p.rooms)),
      raw: properties.map((p) => p.rooms),
      bestIndex: uniqueBestIndex(properties.map((p) => p.rooms), 'high'),
    },
    {
      key: 'bathrooms',
      label: 'Băi',
      values: properties.map((p) => String(p.bathrooms)),
      raw: properties.map((p) => p.bathrooms),
      bestIndex: uniqueBestIndex(properties.map((p) => p.bathrooms), 'high'),
    },
    {
      key: 'floor',
      label: 'Etaj',
      values: properties.map((p) => (p.floor === null || p.floor === undefined ? '—' : p.floor === 0 ? 'Parter' : `Etaj ${p.floor}`)),
      raw: properties.map((p) => p.floor ?? null),
    },
    {
      key: 'year',
      label: 'An construcție',
      values: properties.map((p) => (p.yearBuilt ? String(p.yearBuilt) : '—')),
      raw: properties.map((p) => p.yearBuilt ?? null),
      bestIndex: uniqueBestIndex(properties.map((p) => p.yearBuilt ?? null), 'high'),
    },
    {
      key: 'days',
      label: 'Zile pe piață',
      values: properties.map((p) => {
        const days = contexts[p.id]?.daysOnMarket
        return days === null || days === undefined ? '—' : `${days} zile`
      }),
      raw: properties.map((p) => contexts[p.id]?.daysOnMarket ?? null),
    },
    {
      key: 'trust',
      label: 'Date completate în anunț',
      values: properties.map((p) => {
        const ctx = contexts[p.id]
        if (!ctx) return '—'
        return p.isDemo ? 'Demo' : `${ctx.trustCompleted} din ${ctx.trustTotal} verificări`
      }),
      raw: properties.map((p) => (p.isDemo ? null : contexts[p.id]?.trustCompleted ?? null)),
      bestIndex: uniqueBestIndex(
        properties.map((p) => (p.isDemo ? null : contexts[p.id]?.trustCompleted ?? null)),
        'high',
      ),
    },
    {
      key: 'zone',
      label: 'Zonă',
      values: properties.map((p) => p.zone || '—'),
      raw: properties.map((p) => p.zone || null),
    },
    {
      key: 'type',
      label: 'Tip',
      values: properties.map((p) => TYPE_LABELS[canonicalType(p.type)] ?? p.type),
      raw: properties.map((p) => canonicalType(p.type)),
    },
    {
      key: 'transaction',
      label: 'Tranzacție',
      values: properties.map((p) => (canonicalTransaction(p.transaction) === 'RENT' ? 'Închiriere' : 'Vânzare')),
      raw: properties.map((p) => canonicalTransaction(p.transaction)),
    },
  ]
  return rows
}

export function differencesOnly(rows: CompareRowData[]): CompareRowData[] {
  return rows.filter((row) => new Set(row.raw.map((v) => String(v))).size > 1)
}

/** Shareable compare URL: /compara?ids=a,b,c (max 3, like the sheet). */
export function buildCompareUrl(ids: string[]): string {
  const unique = [...new Set(ids.filter(Boolean))].slice(0, 3)
  return unique.length ? `/compara?ids=${unique.map(encodeURIComponent).join(',')}` : '/compara'
}

export function parseCompareIds(search: string): string[] {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const raw = params.get('ids') ?? ''
  return [...new Set(raw.split(',').map((id) => decodeURIComponent(id.trim())).filter(Boolean))].slice(0, 3)
}

// ─── Saved searches: match reasons + last-check snapshot ────────────────

function comparable(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}


const TYPE_ALIASES: Record<string, string> = {
  apartament: 'APARTMENT', apartment: 'APARTMENT', casa: 'HOUSE', house: 'HOUSE',
  vila: 'VILLA', villa: 'VILLA', teren: 'LAND', land: 'LAND',
  comercial: 'COMMERCIAL', 'spatiu comercial': 'COMMERCIAL', commercial: 'COMMERCIAL',
}
const TRANSACTION_ALIASES: Record<string, string> = {
  vanzare: 'SALE', sale: 'SALE', inchiriere: 'RENT', rent: 'RENT',
}
function canonicalType(value: string): string {
  return TYPE_ALIASES[comparable(value)] ?? value.toUpperCase()
}
function canonicalTransaction(value: string): string {
  return TRANSACTION_ALIASES[comparable(value)] ?? value.toUpperCase()
}
export function isRent(property: Property): boolean {
  return canonicalTransaction(property.transaction) === 'RENT'
}

export interface MatchResult {
  matches: boolean
  /** Criteria this listing satisfies, in plain Romanian. */
  reasons: string[]
  /** Criteria it fails (empty when it matches). */
  failed: string[]
}

/**
 * Mirrors the catalog API filter semantics (src/app/api/properties):
 * rooms/area/price are ranges, zone/type/transaction are exact
 * (diacritic-insensitive), keyword searches title/description/address/zone.
 */
export function matchReasons(property: Property, filters: SavedSearch['filters']): MatchResult {
  const reasons: string[] = []
  const failed: string[] = []
  const check = (ok: boolean, reason: string, fail: string) => {
    if (ok) reasons.push(reason)
    else failed.push(fail)
  }

  if (filters.transaction) {
    check(
      canonicalTransaction(property.transaction) === canonicalTransaction(filters.transaction),
      canonicalTransaction(filters.transaction) === 'RENT' ? 'Închiriere' : 'Vânzare',
      'Alt tip de tranzacție',
    )
  }
  if (filters.selectedType) {
    check(
      canonicalType(property.type) === canonicalType(filters.selectedType),
      TYPE_LABELS[canonicalType(filters.selectedType)] ?? filters.selectedType,
      'Alt tip de proprietate',
    )
  }
  if (filters.selectedZone) {
    check(
      comparable(property.zone ?? '') === comparable(filters.selectedZone),
      `În zona ${filters.selectedZone}`,
      `Nu e în zona ${filters.selectedZone}`,
    )
  }
  if (filters.rooms) {
    check(
      property.rooms >= filters.rooms,
      `${property.rooms} camere (minim ${filters.rooms})`,
      `Doar ${property.rooms} camere (minim ${filters.rooms})`,
    )
  }
  const [minPrice, maxPrice] = restorePriceRange(filters.priceRange, filters.priceRangeVersion)
  if (minPrice > 0 || maxPrice !== null) {
    const ok = property.price >= minPrice && (maxPrice === null || property.price <= maxPrice)
    const budget =
      minPrice > 0 && maxPrice !== null
        ? `${eur(minPrice)}–${eur(maxPrice)}`
        : maxPrice !== null
          ? `până la ${eur(maxPrice)}`
          : `de la ${eur(minPrice)}`
    check(ok, `Preț ${eur(property.price)} în bugetul ${budget}`, `Preț ${eur(property.price)} în afara bugetului ${budget}`)
  }
  const minArea = filters.minArea ? Number(filters.minArea) : 0
  const maxArea = filters.maxArea ? Number(filters.maxArea) : null
  if (minArea > 0 || maxArea !== null) {
    const ok = property.areaSqm >= minArea && (maxArea === null || property.areaSqm <= maxArea)
    check(
      ok,
      `${num(property.areaSqm)} m² în intervalul cerut`,
      `${num(property.areaSqm)} m² în afara intervalului cerut`,
    )
  }
  if (filters.featuredOnly) {
    check(property.featured, 'Marcat ca evidențiat de proprietar', 'Nu e marcat ca evidențiat')
  }
  if (filters.virtualTourFilter && filters.virtualTourFilter !== 'all') {
    const hasTour = Boolean(property.virtualTour)
    check(
      filters.virtualTourFilter === 'with' ? hasTour : !hasTour,
      filters.virtualTourFilter === 'with' ? 'Are tur virtual' : 'Fără tur virtual',
      filters.virtualTourFilter === 'with' ? 'Nu are tur virtual' : 'Are tur virtual',
    )
  }
  if (isValidPolygon(filters.mapPolygon)) {
    check(
      isWithinPolygon(property, filters.mapPolygon),
      'În zona desenată pe hartă',
      'În afara zonei desenate pe hartă',
    )
  }
  const query = filters.searchQuery?.trim()
  if (query) {
    const haystack = [property.title, property.description, property.address, property.zone]
      .map((value) => comparable(value ?? ''))
    check(
      haystack.some((value) => value.includes(comparable(query))),
      `Conține „${query}”`,
      `Nu conține „${query}”`,
    )
  }

  return { matches: failed.length === 0, reasons, failed }
}

export interface SavedSearchCheck {
  lastCheckedAt: string
  seenIds: string[]
  /** Price per matched listing at last check — enables drop detection. */
  prices: Record<string, number>
}

export function parseSavedSearchChecks(value: unknown): Record<string, SavedSearchCheck> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: Record<string, SavedSearchCheck> = {}
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') continue
    const check = raw as Partial<SavedSearchCheck>
    if (typeof check.lastCheckedAt !== 'string' || !Number.isFinite(Date.parse(check.lastCheckedAt))) continue
    const prices: Record<string, number> = {}
    if (check.prices && typeof check.prices === 'object') {
      for (const [pid, price] of Object.entries(check.prices)) {
        if (typeof price === 'number' && Number.isFinite(price) && price > 0) prices[pid] = price
      }
    }
    result[id] = {
      lastCheckedAt: check.lastCheckedAt,
      seenIds: Array.isArray(check.seenIds)
        ? check.seenIds.filter((v): v is string => typeof v === 'string')
        : [],
      prices,
    }
  }
  return result
}

export const SAVED_SEARCH_CHECKS_UPDATED = 'pm-saved-search-checks-updated'

export function readSavedSearchChecks(): Record<string, SavedSearchCheck> {
  try {
    const raw = window.localStorage.getItem(LS_KEYS.SAVED_SEARCH_CHECKS)
    return raw ? parseSavedSearchChecks(JSON.parse(raw)) : {}
  } catch {
    return {}
  }
}

export function recordSavedSearchCheck(
  searchId: string,
  matches: Property[],
  now: Date = new Date(),
): Record<string, SavedSearchCheck> {
  const current = readSavedSearchChecks()
  const next = {
    ...current,
    [searchId]: {
      lastCheckedAt: now.toISOString(),
      seenIds: matches.map((p) => p.id),
      prices: Object.fromEntries(matches.map((p) => [p.id, p.price])),
    },
  }
  try {
    window.localStorage.setItem(LS_KEYS.SAVED_SEARCH_CHECKS, JSON.stringify(next))
    window.dispatchEvent(new Event(SAVED_SEARCH_CHECKS_UPDATED))
  } catch {
    // Storage unavailable: the check simply is not remembered.
  }
  return next
}

export interface SavedSearchDiff {
  /** Matches not present at the last check (empty on first check). */
  newMatches: Property[]
  /** Matches whose price dropped since the snapshot was stored. */
  priceDrops: { property: Property; from: number; to: number }[]
  /** How many previously seen matches no longer match. */
  removedCount: number
  isFirstCheck: boolean
}

export function diffSavedSearchCheck(
  previous: SavedSearchCheck | undefined,
  matches: Property[],
): SavedSearchDiff {
  if (!previous) {
    return { newMatches: [], priceDrops: [], removedCount: 0, isFirstCheck: true }
  }
  const seen = new Set(previous.seenIds)
  const currentIds = new Set(matches.map((p) => p.id))
  return {
    newMatches: matches.filter((p) => !seen.has(p.id)),
    priceDrops: matches.flatMap((p) => {
      const from = previous.prices[p.id]
      return from !== undefined && p.price < from ? [{ property: p, from, to: p.price }] : []
    }),
    removedCount: previous.seenIds.filter((id) => !currentIds.has(id)).length,
    isFirstCheck: false,
  }
}
