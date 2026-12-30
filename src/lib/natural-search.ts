import { buildCatalogUrl, type CatalogFilterState } from '@/lib/catalog-url'

/**
 * Deterministic Romanian natural-language query parsing (Phase 11).
 *
 * Pure, local, rule-based: no AI, no network, no invented vocabulary.
 * Zone names are supplied by the caller from the real catalog data source
 * (useZones()); the parser only recognises zones it is given. Anything it
 * cannot map to an existing catalog filter is returned in `unparsed` and/or
 * `warnings` instead of being silently dropped or guessed.
 *
 * Explicitly NOT supported (stated in warnings, left in the remainder):
 * negation ("nu în Militari", "fără apartament") — except "fără tur
 * virtual", which maps to the existing tur-virtual=fara filter; exact room
 * counts and room maxima (catalog `camere` is a minimum); dormitoare ≠ camere.
 */

export interface NaturalSearchFilters {
  selectedZone: string
  selectedType: string
  transaction: string
  /** Minimum rooms (catalog semantics: camere=N means N or more). */
  rooms: number
  priceMin: number
  priceMax: number | null
  minArea: string
  maxArea: string
  virtualTourFilter: 'all' | 'with' | 'without'
  featuredOnly: boolean
  sort: string
  /** Keyword text (currently only "sector N", which has no dedicated filter). */
  searchQuery: string
}

export interface NaturalSearchChip {
  key: string
  label: string
  /** Original query fragment this chip came from. */
  sourceText: string
}

export interface NaturalSearchResult {
  filters: NaturalSearchFilters
  chips: NaturalSearchChip[]
  /** Query text not mapped to any filter (stopwords removed). */
  unparsed: string
  warnings: string[]
}

const EMPTY_FILTERS: NaturalSearchFilters = {
  selectedZone: '', selectedType: '', transaction: '', rooms: 0,
  priceMin: 0, priceMax: null, minArea: '', maxArea: '',
  virtualTourFilter: 'all', featuredOnly: false, sort: '', searchQuery: '',
}

/** Length-preserving fold: lowercase + strip Romanian diacritics char by char. */
export function foldRo(text: string): string {
  let out = ''
  for (const ch of text.toLowerCase()) {
    const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    out += base.length === 1 ? base : ch
  }
  return out
}

const WORD_NUMBERS: Record<string, number> = {
  o: 1, un: 1, unu: 1, una: 1, doua: 2, doi: 2, trei: 3, patru: 4,
  cinci: 5, sase: 6, sapte: 7, opt: 8, noua: 9, zece: 10,
}

// Amount token: 150000 | 150.000 | 150 000 | 1,5 | 1.5 | 150,5
const AMOUNT = String.raw`\d{1,3}(?:[. ]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?`
const MULTIPLIER = String.raw`k|mii|milioane|milion|mil\.?`
const CURRENCY = String.raw`euro|eur|€`
const AREA_UNIT = String.raw`mp|m2|m²|metri patrati|metru patrat`
const MAX_WORDS = String.raw`sub|pana la|cel mult|maxim|max\.?|mai putin de|<=|<`
const MIN_WORDS = String.raw`peste|de la|cel putin|minim|min\.?|mai mult de|>=|>`

function parseAmount(raw: string, multiplier: string | undefined): number | null {
  const compact = raw.replace(/\s/g, '')
  let value: number
  if (compact.includes('.') && compact.includes(',')) {
    value = Number(compact.replace(/\./g, '').replace(',', '.'))
  } else if (compact.includes(',')) {
    value = Number(compact.replace(',', '.'))
  } else if (compact.includes('.')) {
    const parts = compact.split('.')
    value = parts.slice(1).every((p) => p.length === 3)
      ? Number(parts.join(''))
      : Number(compact)
  } else {
    value = Number(compact)
  }
  if (!Number.isFinite(value) || value < 0) return null
  const mult = multiplier ? foldRo(multiplier).replace('.', '') : ''
  if (mult === 'k' || mult === 'mii') value *= 1_000
  else if (mult === 'milioane' || mult === 'milion' || mult === 'mil') value *= 1_000_000
  return Math.round(value)
}

function formatEur(value: number): string {
  return `${value.toLocaleString('ro-RO')} €`
}

const TYPE_PATTERNS: Array<{ re: RegExp; value: string; label: string }> = [
  { re: /spatiu comercial|spatii comerciale|comercial/, value: 'COMMERCIAL', label: 'Comercial' },
  { re: /garsoniera|garsoniere/, value: 'APARTMENT', label: 'Apartament (garsonieră)' },
  { re: /studio/, value: 'APARTMENT', label: 'Apartament (studio)' },
  { re: /apartament(?:e|ul|ele)?/, value: 'APARTMENT', label: 'Apartament' },
  { re: /casa|case/, value: 'HOUSE', label: 'Casă' },
  { re: /vila|vile/, value: 'VILLA', label: 'Vilă' },
  { re: /teren(?:uri)?/, value: 'LAND', label: 'Teren' },
]

const UNSUPPORTED_FEATURES = [
  'parcare', 'balcon', 'lift', 'mobilat', 'nemobilat', 'etaj', 'bai', 'baie',
  'centrala', 'terasa', 'gradina', 'piscina', 'garaj', 'boxa', 'debara',
]

const STOPWORDS = new Set([
  'caut', 'vreau', 'doresc', 'in', 'la', 'de', 'cu', 'si', 'un', 'o', 'pentru',
  'zona', 'aproape', 'langa', 'pe', 'din', 'sa', 'fie', 'imi', 'as', 'te', 'rog',
  'proprietate', 'proprietati', 'imobil', 'locuinta', 'ceva', 'care', 'este',
])

interface Span { start: number; end: number }

export function parseNaturalSearch(query: string, zoneNames: readonly string[]): NaturalSearchResult {
  const original = query.slice(0, 300)
  const folded = foldRo(original)
  const filters: NaturalSearchFilters = { ...EMPTY_FILTERS }
  const chips: NaturalSearchChip[] = []
  const warnings: string[] = []
  const claimed: Span[] = []
  const blocked: Span[] = []

  const overlaps = (span: Span, list: Span[]) =>
    list.some((s) => span.start < s.end && s.start < span.end)
  const claim = (start: number, end: number) => claimed.push({ start, end })
  const source = (start: number, end: number) => original.slice(start, end).trim()
  const addChip = (key: string, label: string, start: number, end: number) =>
    chips.push({ key, label, sourceText: source(start, end) })

  const eachMatch = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
    const global = new RegExp(re.source, 'g')
    let m: RegExpExecArray | null
    while ((m = global.exec(folded)) !== null) {
      if (m[0].length === 0) { global.lastIndex += 1; continue }
      fn(m)
    }
  }
  const free = (m: RegExpExecArray) =>
    !overlaps({ start: m.index, end: m.index + m[0].length }, claimed)

  // ── Virtual tour first: "fără tur virtual" is the one supported negation.
  eachMatch(/\b(cu|fara)\s+tur\s+virtual\b/, (m) => {
    if (!free(m) || filters.virtualTourFilter !== 'all') return
    filters.virtualTourFilter = m[1] === 'cu' ? 'with' : 'without'
    claim(m.index, m.index + m[0].length)
    addChip('virtualTour', m[1] === 'cu' ? 'Cu tur virtual' : 'Fără tur virtual', m.index, m.index + m[0].length)
  })

  // ── Negation guard: "nu/fără/exceptând …" before a zone/type is NOT
  // applied; the fragment stays in the remainder and is called out.
  const negationBefore = (start: number): boolean => {
    const window = folded.slice(Math.max(0, start - 24), start)
    return /\b(nu|fara|exceptand|in afara de)\b[^,;]*$/.test(window)
      && !/\btur\s+virtual\b/.test(window)
  }

  // ── Price range: "între 100.000 și 200.000 euro", "100k-200k euro"
  const priceRangeRe = new RegExp(
    String.raw`\b(?:intre\s+)?(${AMOUNT})\s*(${MULTIPLIER})?\s*(?:${CURRENCY})?\s*(?:-|–|si)\s*(${AMOUNT})\s*(${MULTIPLIER})?\s*(?:${CURRENCY})\b`)
  eachMatch(priceRangeRe, (m) => {
    if (!free(m)) return
    const lo = parseAmount(m[1]!, m[2] ?? m[4])
    const hi = parseAmount(m[3]!, m[4])
    if (lo === null || hi === null) return
    claim(m.index, m.index + m[0].length)
    if (lo > hi) warnings.push(`Interval de preț inversat („${source(m.index, m.index + m[0].length)}”); am aplicat minimul și maximul în ordinea corectă.`)
    filters.priceMin = Math.min(lo, hi)
    filters.priceMax = Math.max(lo, hi)
    addChip('price', `Preț ${formatEur(filters.priceMin)} – ${formatEur(filters.priceMax)}`, m.index, m.index + m[0].length)
  })

  // ── Area range: "70-90 mp", "între 70 și 90 metri pătrați"
  const areaRangeRe = new RegExp(
    String.raw`\b(?:intre\s+)?(\d+(?:[.,]\d+)?)\s*(?:-|–|si)\s*(\d+(?:[.,]\d+)?)\s*(?:${AREA_UNIT})\b`)
  eachMatch(areaRangeRe, (m) => {
    if (!free(m)) return
    const lo = Math.round(Number(m[1]!.replace(',', '.')))
    const hi = Math.round(Number(m[2]!.replace(',', '.')))
    claim(m.index, m.index + m[0].length)
    if (lo > hi) warnings.push('Interval de suprafață inversat; am aplicat minimul și maximul în ordinea corectă.')
    filters.minArea = String(Math.min(lo, hi))
    filters.maxArea = String(Math.max(lo, hi))
    addChip('area', `Suprafață ${filters.minArea}–${filters.maxArea} m²`, m.index, m.index + m[0].length)
  })

  // ── Rooms range: "2-3 camere" → minimum only, stated honestly.
  eachMatch(/\b(\d+)\s*(?:-|–)\s*(\d+)\s*(?:camere|camera|cam)\b/, (m) => {
    if (!free(m) || filters.rooms > 0) return
    claim(m.index, m.index + m[0].length)
    filters.rooms = Number(m[1])
    warnings.push(`Catalogul filtrează doar numărul minim de camere; „${source(m.index, m.index + m[0].length)}” a devenit „minimum ${m[1]} camere”, fără maxim.`)
    addChip('rooms', `Minimum ${filters.rooms} camere`, m.index, m.index + m[0].length)
  })

  // ── Single price bound / budget. A bare amount needs a comparator, a
  // currency, a k/mii/milioane multiplier, or the word "buget"; a plain
  // number alone is ambiguous and stays unparsed.
  const priceRe = new RegExp(
    String.raw`\b(${MAX_WORDS}|${MIN_WORDS}|buget(?:\s+de)?)?\s*(${AMOUNT})\s*(${MULTIPLIER})?\s*(${CURRENCY})?\b`)
  eachMatch(priceRe, (m) => {
    if (!free(m)) return
    const [whole, comparator, amountRaw, multiplier, currency] = m
    if (!comparator && !multiplier && !currency) return
    // "3 camere" / "70 mp" amounts are claimed by their own rules below;
    // a comparator+amount directly followed by an area unit is area, not price.
    const after = folded.slice(m.index + whole.length, m.index + whole.length + 16)
    if (new RegExp(String.raw`^\s*(?:${AREA_UNIT}|camere|camera)\b`).test(after)) return
    const value = parseAmount(amountRaw!, multiplier)
    if (value === null || value === 0) return
    const isMin = comparator !== undefined && new RegExp(`^(?:${MIN_WORDS})$`).test(comparator)
    const isBudget = comparator !== undefined && comparator.startsWith('buget')
    claim(m.index, m.index + whole.length)
    if (isMin) {
      if (filters.priceMin > 0 && filters.priceMin !== value) {
        warnings.push(`Două prețuri minime diferite; am păstrat primul (${formatEur(filters.priceMin)}).`)
        return
      }
      filters.priceMin = value
      addChip('priceMin', `Preț minim ${formatEur(value)}`, m.index, m.index + whole.length)
    } else {
      if (filters.priceMax !== null && filters.priceMax !== value) {
        warnings.push(`Două bugete maxime diferite; am păstrat primul (${formatEur(filters.priceMax)}).`)
        return
      }
      filters.priceMax = value
      if (!comparator && !isBudget) {
        warnings.push(`„${source(m.index, m.index + whole.length)}” nu spune dacă e minim sau maxim; l-am tratat ca buget maxim.`)
      }
      addChip('priceMax', `Preț maxim ${formatEur(value)}`, m.index, m.index + whole.length)
    }
  })

  // ── Single area bound: "minim 70 mp", "sub 90 m²". Bare "70 mp" is
  // ambiguous (min or max?) and is not applied.
  const areaRe = new RegExp(
    String.raw`\b(${MAX_WORDS}|${MIN_WORDS})?\s*(\d+(?:[.,]\d+)?)\s*(?:${AREA_UNIT})\b`)
  eachMatch(areaRe, (m) => {
    if (!free(m)) return
    const value = Math.round(Number(m[2]!.replace(',', '.')))
    claim(m.index, m.index + m[0].length)
    if (!m[1]) {
      warnings.push(`„${source(m.index, m.index + m[0].length)}” nu spune dacă suprafața e minimă sau maximă; nu am aplicat-o. Scrie „minim ${value} mp” sau „maxim ${value} mp”.`)
      return
    }
    const isMin = new RegExp(`^(?:${MIN_WORDS})$`).test(m[1])
    if (isMin) {
      filters.minArea = String(value)
      addChip('minArea', `Suprafață minimă ${value} m²`, m.index, m.index + m[0].length)
    } else {
      filters.maxArea = String(value)
      addChip('maxArea', `Suprafață maximă ${value} m²`, m.index, m.index + m[0].length)
    }
  })

  // ── Rooms: "3 camere", "trei camere", "minim 2 camere", "exact 3 camere"
  const roomsRe = /\b(exact|cel putin|minim|min\.?)?\s*(\d+|o|un|unu|una|doua|doi|trei|patru|cinci|sase|sapte|opt|noua|zece)\s*\+?\s*(?:camere|camera|cam)\b/
  eachMatch(roomsRe, (m) => {
    if (!free(m)) return
    const value = /^\d+$/.test(m[2]!) ? Number(m[2]) : WORD_NUMBERS[m[2]!]
    claim(m.index, m.index + m[0].length)
    if (value === undefined || value < 1 || value > 20) {
      warnings.push(`Număr de camere nevalid în „${source(m.index, m.index + m[0].length)}”; nu l-am aplicat.`)
      return
    }
    if (filters.rooms > 0 && filters.rooms !== value) {
      warnings.push(`Două numere de camere diferite; am păstrat primul (minimum ${filters.rooms}).`)
      return
    }
    filters.rooms = value
    if (m[1] === 'exact') {
      warnings.push('Catalogul nu poate filtra „exact N camere”, doar „minimum N camere”; am aplicat minimumul.')
    }
    addChip('rooms', `Minimum ${value} camere`, m.index, m.index + m[0].length)
  })
  if (/\bdormitoar(?:e|ul)?\b/.test(folded)) {
    warnings.push('„Dormitoare” nu e același lucru cu „camere” în catalog; nu am convertit numărul de dormitoare.')
  }

  // ── Transaction
  const transactionPatterns: Array<{ re: RegExp; value: string; label: string }> = [
    { re: /\bde\s+inchiriat\b|\binchiriere\b|\binchiriez\b|\bchirie\b/, value: 'RENT', label: 'Închiriere' },
    { re: /\bde\s+vanzare\b|\bvanzare\b|\bcumpar(?:are)?\b/, value: 'SALE', label: 'Vânzare' },
  ]
  for (const pattern of transactionPatterns) {
    eachMatch(pattern.re, (m) => {
      if (!free(m)) return
      if (negationBefore(m.index)) {
        blocked.push({ start: m.index, end: m.index + m[0].length })
        warnings.push(`Negația („${source(Math.max(0, m.index - 12), m.index + m[0].length)}”) nu e suportată; nu am aplicat-o.`)
        return
      }
      claim(m.index, m.index + m[0].length)
      if (filters.transaction && filters.transaction !== pattern.value) {
        warnings.push('Ai menționat și vânzare, și închiriere; am păstrat prima mențiune.')
        return
      }
      if (!filters.transaction) {
        filters.transaction = pattern.value
        addChip('transaction', pattern.label, m.index, m.index + m[0].length)
      }
    })
  }

  // ── Property type (longest/most specific patterns first)
  for (const pattern of TYPE_PATTERNS) {
    eachMatch(new RegExp(String.raw`\b(?:${pattern.re.source})\b`), (m) => {
      if (!free(m) || overlaps({ start: m.index, end: m.index + m[0].length }, blocked)) return
      if (negationBefore(m.index)) {
        blocked.push({ start: m.index, end: m.index + m[0].length })
        warnings.push(`Negația pentru tipul de proprietate („${source(m.index, m.index + m[0].length)}”) nu e suportată; nu am aplicat-o.`)
        return
      }
      claim(m.index, m.index + m[0].length)
      if (filters.selectedType && filters.selectedType !== pattern.value) {
        warnings.push('Ai menționat două tipuri de proprietate; catalogul acceptă unul singur, am păstrat primul.')
        return
      }
      if (!filters.selectedType) {
        filters.selectedType = pattern.value
        addChip('type', pattern.label, m.index, m.index + m[0].length)
      }
    })
  }

  // ── Zone: only names supplied by the caller, longest first,
  // diacritics-insensitive. Multiple distinct zones cannot be applied
  // (catalog has a single zone filter) — stated, not silently picked.
  const zoneMatches: Array<{ name: string; start: number; end: number }> = []
  const sortedZones = [...new Set(zoneNames.filter(Boolean))]
    .sort((a, b) => foldRo(b).length - foldRo(a).length)
  for (const name of sortedZones) {
    const escaped = foldRo(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    eachMatch(new RegExp(String.raw`(?<![a-z0-9])${escaped}(?![a-z0-9])`), (m) => {
      const span = { start: m.index, end: m.index + m[0].length }
      if (overlaps(span, claimed) || overlaps(span, blocked)) return
      if (zoneMatches.some((z) => overlaps(span, [z]))) return
      if (negationBefore(m.index)) {
        blocked.push(span)
        warnings.push(`Negația pentru zonă („nu în ${name}”) nu e suportată; nu am exclus zona.`)
        return
      }
      zoneMatches.push({ name, start: m.index, end: m.index + m[0].length })
    })
  }
  const distinctZones = [...new Set(zoneMatches.map((z) => z.name))]
  for (const z of zoneMatches) claim(z.start, z.end)
  if (distinctZones.length === 1) {
    const z = zoneMatches[0]!
    filters.selectedZone = z.name
    addChip('zone', `Zonă: ${z.name}`, z.start, z.end)
    const before = folded.slice(Math.max(0, z.start - 16), z.start)
    if (/\b(langa|aproape de)\s*$/.test(before)) {
      warnings.push(`„Lângă ${z.name}” a fost aplicat ca filtru exact pe zona ${z.name}; catalogul nu caută după proximitate în această căutare.`)
    }
  } else if (distinctZones.length > 1) {
    warnings.push(`Ai menționat mai multe zone (${distinctZones.join(', ')}); catalogul acceptă o singură zonă, așa că nu am aplicat niciuna.`)
  }

  // ── Sector: no dedicated catalog filter → keyword text, labelled as such.
  eachMatch(/\bsector(?:ul)?\s*([1-6])\b/, (m) => {
    if (!free(m)) return
    claim(m.index, m.index + m[0].length)
    filters.searchQuery = `Sector ${m[1]}`
    warnings.push('Sectorul nu e un filtru dedicat în catalog; l-am aplicat ca text de căutare („Sector ' + m[1] + '”).')
    addChip('searchQuery', `Text de căutare: Sector ${m[1]}`, m.index, m.index + m[0].length)
  })

  // ── Sort + featured
  const sortPatterns: Array<{ re: RegExp; value: string; label: string }> = [
    { re: /\bcel(?:e)? mai ieftin(?:e)?\b|\bpret crescator\b/, value: 'priceAsc', label: 'Sortare: preț crescător' },
    { re: /\bcel(?:e)? mai scump(?:e)?\b|\bpret descrescator\b/, value: 'priceDesc', label: 'Sortare: preț descrescător' },
    { re: /\bcele mai noi\b|\bcel mai nou\b/, value: 'newest', label: 'Sortare: cele mai noi' },
  ]
  for (const pattern of sortPatterns) {
    eachMatch(pattern.re, (m) => {
      if (!free(m) || filters.sort) return
      claim(m.index, m.index + m[0].length)
      filters.sort = pattern.value
      addChip('sort', pattern.label, m.index, m.index + m[0].length)
    })
  }
  eachMatch(/\bpopulare\b/, (m) => {
    if (!free(m) || filters.featuredOnly) return
    claim(m.index, m.index + m[0].length)
    filters.featuredOnly = true
    addChip('featured', 'Doar evidențiate', m.index, m.index + m[0].length)
  })

  // ── Unsupported features: named honestly, left in the remainder.
  const unsupported = UNSUPPORTED_FEATURES.filter((word) =>
    new RegExp(String.raw`\b${word}\b`).test(folded))
  if (unsupported.length > 0) {
    warnings.push(`Fără filtru dedicat în catalog: ${unsupported.join(', ')}. Rămân în textul neinterpretat.`)
  }

  // ── Remainder: original text minus claimed spans minus stopwords.
  let remainder = ''
  let cursor = 0
  for (const span of [...claimed].sort((a, b) => a.start - b.start)) {
    if (span.start > cursor) remainder += original.slice(cursor, span.start) + ' '
    cursor = Math.max(cursor, span.end)
  }
  remainder += original.slice(cursor)
  const unparsed = remainder
    .split(/[\s,;]+/)
    .filter((token) => token && !STOPWORDS.has(foldRo(token).replace(/[^\p{L}\p{N}]/gu, '')))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()

  return { filters, chips, unparsed, warnings }
}

/** Map parsed filters onto catalog state fields (existing URL params). */
export function naturalSearchToCatalogState(
  result: NaturalSearchResult,
  options: { includeUnparsedAsText?: boolean } = {},
): Partial<CatalogFilterState> {
  const f = result.filters
  const text = [f.searchQuery, options.includeUnparsedAsText ? result.unparsed : '']
    .filter(Boolean).join(' ').trim()
  return {
    searchQuery: text,
    selectedZone: f.selectedZone,
    selectedType: f.selectedType,
    transaction: f.transaction,
    priceRange: [f.priceMin, f.priceMax],
    rooms: f.rooms,
    minArea: f.minArea,
    maxArea: f.maxArea,
    featuredOnly: f.featuredOnly,
    virtualTourFilter: f.virtualTourFilter,
    sort: f.sort,
  }
}

export function naturalSearchUrl(
  result: NaturalSearchResult,
  options: { includeUnparsedAsText?: boolean } = {},
): string {
  return buildCatalogUrl(naturalSearchToCatalogState(result, options))
}
