import { foldRo } from './natural-search'

/**
 * Romanian catalog search relevance (Phase 119).
 *
 * Before: the text query was one whole-phrase, diacritic-insensitive
 * substring over title/description/address/zone — "garsoniera
 * militari" matched nothing unless a listing contained that exact
 * phrase, and type/transaction words ("chirie", "apartament") only
 * matched when the copy happened to contain them.
 *
 * Now, transparently:
 * - The query is tokenized; EVERY token must match somewhere (AND).
 * - Matching is diacritic-insensitive (foldRo) and prefix-based for
 *   tokens of 4+ chars, so apartament/apartamente/apartamentul and
 *   garsoniera/garsonieră behave the same.
 * - A small, exported synonym map expands known Romanian real-estate
 *   words to the catalog's own type/transaction labels and word
 *   variants. The expansion is shown to the user (describeExpansion)
 *   — no hidden stemming, no embeddings, no AI.
 * - Relevance score is a disclosed sum of per-field points (title 3,
 *   zone/address/type/transaction label 2, description 1; a match
 *   only via a synonym scores one point less, minimum 1, so the
 *   exact word outranks its synonym). It orders results
 *   ONLY when the user picks the "Relevanță" sort; the default order
 *   is unchanged and featured/paid boosts do not exist.
 */

export interface SynonymGroup {
  /** Folded query tokens that trigger the group. */
  triggers: readonly string[]
  /** Folded terms any of which satisfies the token. */
  terms: readonly string[]
  /** User-facing explanation of the expansion. */
  label: string
}

export const SEARCH_SYNONYMS: readonly SynonymGroup[] = [
  {
    triggers: ['garsoniera', 'garsoniere', 'studio'],
    terms: ['garsoniera', 'studio', 'apartament'],
    label: 'garsonieră/studio → și anunțuri de tip Apartament',
  },
  {
    triggers: ['apartament', 'apartamente', 'apt'],
    terms: ['apartament', 'garsoniera', 'studio'],
    label: 'apartament → include garsoniere/studiouri',
  },
  {
    triggers: ['casa', 'case'],
    terms: ['casa', 'vila'],
    label: 'casă → include vile',
  },
  {
    triggers: ['vila', 'vile'],
    terms: ['vila', 'casa'],
    label: 'vilă → include case',
  },
  {
    triggers: ['teren', 'terenuri', 'parcela'],
    terms: ['teren', 'parcela'],
    label: 'teren/parcelă → anunțuri de tip Teren',
  },
  {
    triggers: ['comercial', 'spatiu'],
    terms: ['comercial', 'spatiu'],
    label: 'spațiu comercial → anunțuri de tip Comercial',
  },
  {
    triggers: ['chirie', 'inchiriere', 'inchiriez', 'rent'],
    terms: ['inchiriere', 'chirie'],
    label: 'chirie → anunțuri de închiriere',
  },
  {
    triggers: ['vanzare', 'cumparare', 'vand', 'cumpar'],
    terms: ['vanzare'],
    label: 'vânzare/cumpărare → anunțuri de vânzare',
  },
  {
    triggers: ['metrou', 'metro'],
    terms: ['metrou'],
    label: 'metrou → mențiuni de metrou în anunț',
  },
  {
    triggers: ['parcare', 'garaj', 'loc'],
    terms: ['parcare', 'garaj'],
    label: 'parcare/garaj → mențiuni în anunț',
  },
  {
    triggers: ['balcon', 'terasa', 'logie'],
    terms: ['balcon', 'terasa', 'logie'],
    label: 'balcon/terasă/logie → mențiuni în anunț',
  },
  {
    triggers: ['mobilat', 'mobilata', 'utilat'],
    terms: ['mobilat', 'utilat'],
    label: 'mobilat/utilat → mențiuni în anunț',
  },
]

const TYPE_LABELS: Record<string, string> = {
  APARTMENT: 'apartament garsoniera studio',
  HOUSE: 'casa',
  VILLA: 'vila casa',
  LAND: 'teren parcela',
  COMMERCIAL: 'spatiu comercial',
}

const TRANSACTION_LABELS: Record<string, string> = {
  SALE: 'vanzare',
  RENT: 'inchiriere chirie',
}

export interface SearchableListing {
  title: string
  description?: string | null
  address?: string | null
  zone?: string | null
  type?: string | null
  transaction?: string | null
}

export interface ExpandedToken {
  token: string
  terms: string[]
  /** Synonym label when expansion happened, else null. */
  expansionLabel: string | null
}

export function tokenizeSearchQuery(query: string): string[] {
  return foldRo(query)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2)
    .slice(0, 8)
}

export function expandSearchQuery(query: string): ExpandedToken[] {
  return tokenizeSearchQuery(query).map((token) => {
    const group = SEARCH_SYNONYMS.find((candidate) =>
      candidate.triggers.some(
        (trigger) => trigger === token || (token.length >= 4 && trigger.startsWith(token)),
      ),
    )
    if (!group) return { token, terms: [token], expansionLabel: null }
    return { token, terms: [...new Set([token, ...group.terms])], expansionLabel: group.label }
  })
}

/** User-visible disclosure lines for the expansions actually applied. */
export function describeSearchExpansion(query: string): string[] {
  const labels = expandSearchQuery(query)
    .map((expanded) => expanded.expansionLabel)
    .filter((label): label is string => label !== null)
  return [...new Set(labels)]
}

function fieldMatchesTerm(foldedField: string, term: string): boolean {
  if (!foldedField) return false
  if (term.length >= 4) {
    return foldedField
      .split(/[^a-z0-9]+/)
      .some((word) => word.startsWith(term) || term.startsWith(word) && word.length >= 4)
  }
  return foldedField.includes(term)
}

export interface SearchMatch {
  matched: boolean
  /** Disclosed relevance points; 0 when not matched. */
  score: number
  /** Per-token best field, for explanation/debugging. */
  tokenFields: Record<string, string>
}

export const SEARCH_FIELD_POINTS = {
  title: 3,
  zone: 2,
  address: 2,
  type: 2,
  transaction: 2,
  description: 1,
} as const

export function matchListingSearch(listing: SearchableListing, query: string): SearchMatch {
  const expanded = expandSearchQuery(query)
  if (expanded.length === 0) return { matched: true, score: 0, tokenFields: {} }
  const fields: Array<[keyof typeof SEARCH_FIELD_POINTS, string]> = [
    ['title', foldRo(listing.title ?? '')],
    ['zone', foldRo(listing.zone ?? '')],
    ['address', foldRo(listing.address ?? '')],
    ['type', TYPE_LABELS[(listing.type ?? '').toUpperCase()] ?? foldRo(listing.type ?? '')],
    ['transaction', TRANSACTION_LABELS[(listing.transaction ?? '').toUpperCase()] ?? foldRo(listing.transaction ?? '')],
    ['description', foldRo(listing.description ?? '')],
  ]
  let score = 0
  const tokenFields: Record<string, string> = {}
  for (const { token, terms } of expanded) {
    let best = 0
    let bestField = ''
    for (const [field, folded] of fields) {
      const exact = fieldMatchesTerm(folded, token)
      const viaSynonym = !exact && terms.some((term) => term !== token && fieldMatchesTerm(folded, term))
      if (exact || viaSynonym) {
        const points = exact
          ? SEARCH_FIELD_POINTS[field]
          : Math.max(1, SEARCH_FIELD_POINTS[field] - 1)
        if (points > best) {
          best = points
          bestField = field
        }
      }
    }
    if (best === 0) return { matched: false, score: 0, tokenFields }
    score += best
    tokenFields[token] = bestField
  }
  return { matched: true, score, tokenFields }
}

/**
 * Relevance ordering: score desc, then newer first, then id — the
 * same disclosed tie-break as every other catalog sort.
 */
export function sortBySearchRelevance<T extends SearchableListing & { id: string; createdAt: string }>(
  listings: readonly T[],
  query: string,
): T[] {
  return listings
    .map((listing) => ({ listing, score: matchListingSearch(listing, query).score }))
    .sort((a, b) =>
      b.score - a.score
      || (Date.parse(b.listing.createdAt) || 0) - (Date.parse(a.listing.createdAt) || 0)
      || a.listing.id.localeCompare(b.listing.id))
    .map((entry) => entry.listing)
}
