import type { Property } from '@/lib/types'

/**
 * Search ranking transparency (Phase 51).
 *
 * Verified against the code (2026-12-30):
 * - The catalog has NO paid/hidden boost. Ordering is a plain sort on
 *   one user-chosen field (price, area, creation date), driving time,
 *   or — only when the user explicitly picks it (Phase 119) — the
 *   disclosed text-relevance score from search-relevance.ts. The
 *   default order never reorders by relevance.
 * - `featured` is a flag the listing owner/agent sets themselves in the
 *   publish/edit form. There is no payment, popularity metric, or view count
 *   behind it, so it must never be labelled "popular". In the catalog it is
 *   only an opt-in filter ("Doar evidențiate") and a badge; it does not move
 *   a listing up or down. Its single ordering effect is the homepage
 *   selection strip, which discloses it (see acasa-page).
 * - The one scored ranking is "Proprietăți similare" on the detail page.
 *   Its factors and points are exported here so the UI can show the exact
 *   breakdown. `featured` used to break score ties there — a hidden boost;
 *   removed in Phase 51 in favour of a disclosed deterministic tie-break.
 */

export type CatalogSort = 'newest' | 'relevance' | 'priceAsc' | 'priceDesc' | 'areaDesc' | 'commuteAsc' | 'commute2Asc' | 'commuteSumAsc' | 'commuteMaxAsc'

export const CATALOG_SORT_OPTIONS: ReadonlyArray<{ value: CatalogSort; label: string }> = [
  { value: 'newest', label: 'Cele mai noi' },
  { value: 'relevance', label: 'Relevanță (după textul căutat)' },
  { value: 'priceAsc', label: 'Preț crescător' },
  { value: 'priceDesc', label: 'Preț descrescător' },
  { value: 'areaDesc', label: 'Suprafață' },
  { value: 'commuteAsc', label: 'Timp de drum' },
  { value: 'commute2Asc', label: 'Timp de drum — destinația 2' },
  { value: 'commuteSumAsc', label: 'Timp de drum — suma' },
  { value: 'commuteMaxAsc', label: 'Timp de drum — cel mai lung' },
]

/** Unknown/empty sort values fall back to the API default: newest first. */
export function normalizeCatalogSort(value: string | null | undefined): CatalogSort {
  switch (value) {
    case 'relevance':
    case 'priceAsc':
    case 'priceDesc':
    case 'areaDesc':
    case 'commuteAsc':
    case 'commute2Asc':
    case 'commuteSumAsc':
    case 'commuteMaxAsc':
      return value
    default:
      return 'newest'
  }
}

export function catalogSortLabel(sort: CatalogSort): string {
  return CATALOG_SORT_OPTIONS.find((option) => option.value === sort)?.label ?? 'Cele mai noi'
}

export interface SortExplanation {
  sort: CatalogSort
  title: string
  /** One-sentence rule the user can verify against the visible values. */
  rule: string
  /** Every input that can affect the order — and, explicitly, what cannot. */
  factors: string[]
  /** The no-boost statement, worded to match what the code actually does. */
  noBoost: string
}

const SORT_RULES: Record<CatalogSort, string> = {
  newest: 'Anunțurile sunt ordonate după data publicării, de la cel mai nou la cel mai vechi.',
  relevance: 'Anunțurile sunt ordonate după scorul de relevanță al textului căutat: titlu 3 puncte, zonă/adresă/tip/tranzacție 2 puncte, descriere 1 punct, pentru fiecare cuvânt căutat (potrivirea doar prin sinonim valorează cu un punct mai puțin); fără text căutat, ordinea este cea mai nouă întâi.',
  priceAsc: 'Anunțurile sunt ordonate după preț, de la cel mai mic la cel mai mare.',
  priceDesc: 'Anunțurile sunt ordonate după preț, de la cel mai mare la cel mai mic.',
  areaDesc: 'Anunțurile sunt ordonate după suprafață, de la cea mai mare la cea mai mică.',
  commuteAsc:
    'Anunțurile sunt ordonate după timpul de drum cu mașina spre destinația aleasă, de la cel mai scurt la cel mai lung; anunțurile fără timp calculat apar la final.',
  commute2Asc:
    'Anunțurile sunt ordonate după timpul de drum cu mașina spre a doua destinație aleasă, de la cel mai scurt la cel mai lung; anunțurile fără timp calculat spre ea apar la final.',
  commuteSumAsc:
    'Anunțurile sunt ordonate după suma timpilor de drum cu mașina spre cele două destinații alese, de la cea mai mică la cea mai mare; anunțurile fără timp calculat pentru oricare destinație apar la final.',
  commuteMaxAsc:
    'Anunțurile sunt ordonate după cel mai lung dintre timpii de drum cu mașina spre cele două destinații alese, de la cel mai scurt la cel mai lung; anunțurile fără timp calculat pentru oricare destinație apar la final.',
}

export interface SortExplanationContext {
  featuredOnly?: boolean
  hasQuery?: boolean
}

export function explainCatalogSort(
  value: string | null | undefined,
  context: SortExplanationContext = {},
): SortExplanation {
  const sort = normalizeCatalogSort(value)
  const factors = [
    sort === 'relevance'
      ? 'Scorul de relevanță este suma punctelor pe câmp pentru fiecare cuvânt căutat (titlu 3, zonă/adresă/tip/tranzacție 2, descriere 1); sinonimele românești cunoscute (garsonieră↔apartament, chirie↔închiriere etc.) sunt afișate lângă căutare.'
      : 'Un singur criteriu de ordonare, ales de tine din lista de sortare; relevanța textului nu reordonează decât dacă alegi explicit sortarea „Relevanță”.',
    'La valori egale ale criteriului, anunțul mai nou apare primul; dacă și data e identică, ordinea e stabilită după identificatorul anunțului.',
  ]
  if (context.hasQuery && sort !== 'relevance') {
    factors.push('Textul căutat filtrează anunțurile (toate cuvintele trebuie să apară în titlu, descriere, adresă, zonă, tip sau tranzacție, fără diacritice, cu sinonimele afișate); nu schimbă ordinea rezultatelor la sortarea curentă.')
  }
  if (sort === 'relevance' && !context.hasQuery) {
    factors.push('Fără text căutat nu există scor de relevanță: rezultatele apar cele mai noi întâi.')
  }
  if (context.featuredOnly) {
    factors.push('Filtrul „Doar evidențiate” arată numai anunțurile marcate ca evidențiate de proprietar sau agent; ordinea dintre ele rămâne cea aleasă de tine.')
  }
  return {
    sort,
    title: `Ordine: ${catalogSortLabel(sort)}`,
    rule: SORT_RULES[sort],
    factors,
    noBoost:
      'Niciun anunț nu urcă în catalog contra cost sau prin promovare ascunsă: marcajul „Evidențiat” este setat de proprietar sau agent, nu măsoară popularitatea și nu influențează ordinea din catalog.',
  }
}

type RankableProperty = Pick<Property, 'id' | 'price' | 'areaSqm' | 'createdAt'>

function createdAtMs(property: RankableProperty): number {
  const ms = Date.parse(property.createdAt)
  return Number.isFinite(ms) ? ms : 0
}

/**
 * Deterministic catalog comparator. Commute sorts are applied client-side
 * by applyCommuteMulti (they need routing results), so here they fall back
 * to newest — the same order the API returns before the commute re-sort.
 */
export function compareCatalogProperties(
  a: RankableProperty,
  b: RankableProperty,
  sort: CatalogSort,
): number {
  let primary = 0
  switch (sort) {
    case 'priceAsc':
      primary = a.price - b.price
      break
    case 'priceDesc':
      primary = b.price - a.price
      break
    case 'areaDesc':
      primary = b.areaSqm - a.areaSqm
      break
    default:
      primary = createdAtMs(b) - createdAtMs(a)
  }
  if (primary !== 0) return primary
  const byDate = createdAtMs(b) - createdAtMs(a)
  if (byDate !== 0) return byDate
  return a.id.localeCompare(b.id)
}

export function sortCatalogProperties<T extends RankableProperty>(
  properties: readonly T[],
  value: string | null | undefined,
): T[] {
  const sort = normalizeCatalogSort(value)
  return [...properties].sort((a, b) => compareCatalogProperties(a, b, sort))
}

export interface ListingSortFactor {
  /** e.g. "Preț" — the field that decided this listing's position. */
  criterion: string
  /** e.g. "120.000 EUR" — the listing's own value for that field. */
  value: string
  /** Honest extra notes (demo, featured) that do not affect the order. */
  notes: string[]
}

function formatPriceValue(property: Pick<Property, 'price' | 'currency'>): string {
  const amount = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 0 }).format(property.price)
  return `${amount} ${property.currency || 'EUR'}`
}

function formatDateValue(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'dată neprecizată'
  return new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' }).format(date)
}

export interface ListingFactorContext {
  /** Driving minutes for the commute criterion (leg, sum or worst leg); null/undefined = unknown. */
  commuteMinutes?: number | null
}

/** Per-listing factor line: the exact value that placed it where it is. */
export function listingSortFactor(
  property: Pick<Property, 'price' | 'currency' | 'areaSqm' | 'createdAt' | 'featured' | 'isDemo'>,
  value: string | null | undefined,
  context: ListingFactorContext = {},
): ListingSortFactor {
  const sort = normalizeCatalogSort(value)
  const notes: string[] = []
  if (property.isDemo) notes.push('Anunț Demo')
  if (property.featured) notes.push('Evidențiat de proprietar/agent — fără efect asupra ordinii')
  switch (sort) {
    case 'relevance':
      return { criterion: 'Relevanță', value: 'scor din textul căutat (titlu 3, zonă/adresă/tip 2, descriere 1)', notes }
    case 'priceAsc':
    case 'priceDesc':
      return { criterion: 'Preț', value: formatPriceValue(property), notes }
    case 'areaDesc':
      return {
        criterion: 'Suprafață',
        value: `${new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 0 }).format(property.areaSqm)} m²`,
        notes,
      }
    case 'commuteAsc':
    case 'commute2Asc':
    case 'commuteSumAsc':
    case 'commuteMaxAsc': {
      const minutes = context.commuteMinutes
      return {
        criterion: sort === 'commute2Asc'
          ? 'Timp de drum (destinația 2)'
          : sort === 'commuteSumAsc'
            ? 'Timp de drum (suma)'
            : sort === 'commuteMaxAsc'
              ? 'Timp de drum (cel mai lung)'
              : 'Timp de drum',
        value:
          typeof minutes === 'number' && Number.isFinite(minutes)
            ? `${Math.round(minutes)} min cu mașina`
            : 'necunoscut — afișat la final',
        notes,
      }
    }
    default:
      return { criterion: 'Publicat', value: formatDateValue(property.createdAt), notes }
  }
}

// ── "Proprietăți similare": the one scored ranking, fully disclosed ──

export interface RelatedFactor {
  label: string
  points: number
  maxPoints: number
  matched: boolean
}

export interface RelatedBreakdown {
  score: number
  maxScore: number
  factors: RelatedFactor[]
}

export const RELATED_MAX_SCORE = 12

export function explainRelatedScore(
  property: Pick<Property, 'zone' | 'transaction' | 'type' | 'price'>,
  candidate: Pick<Property, 'zone' | 'transaction' | 'type' | 'price'>,
): RelatedBreakdown {
  const priceDifference = Math.abs(candidate.price - property.price) / Math.max(property.price, 1)
  const pricePoints = priceDifference <= 0.2 ? 2 : priceDifference <= 0.4 ? 1 : 0
  const factors: RelatedFactor[] = [
    { label: `Aceeași zonă (${property.zone})`, points: candidate.zone === property.zone ? 5 : 0, maxPoints: 5, matched: candidate.zone === property.zone },
    { label: 'Același tip de tranzacție', points: candidate.transaction === property.transaction ? 3 : 0, maxPoints: 3, matched: candidate.transaction === property.transaction },
    { label: 'Același tip de proprietate', points: candidate.type === property.type ? 2 : 0, maxPoints: 2, matched: candidate.type === property.type },
    {
      label: pricePoints === 2 ? 'Preț apropiat (diferență ≤ 20%)' : pricePoints === 1 ? 'Preț relativ apropiat (diferență ≤ 40%)' : 'Preț apropiat',
      points: pricePoints,
      maxPoints: 2,
      matched: pricePoints > 0,
    },
  ]
  return {
    score: factors.reduce((total, factor) => total + factor.points, 0),
    maxScore: RELATED_MAX_SCORE,
    factors,
  }
}

export interface RelatedListing {
  property: Property
  breakdown: RelatedBreakdown
}

/**
 * Related listings with their score breakdown. Tie-break is disclosed and
 * boost-free: newer first, then listing id. `featured` plays no part.
 */
export function getRelatedListings(
  property: Property,
  candidates: readonly Property[],
  limit = 3,
): RelatedListing[] {
  return candidates
    .filter((candidate) => candidate.id !== property.id && candidate.status === 'PUBLISHED')
    .map((candidate) => ({ property: candidate, breakdown: explainRelatedScore(property, candidate) }))
    .sort(
      (a, b) =>
        b.breakdown.score - a.breakdown.score ||
        createdAtMs(b.property) - createdAtMs(a.property) ||
        a.property.id.localeCompare(b.property.id),
    )
    .slice(0, Math.max(0, limit))
}
