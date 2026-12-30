import { CURRENCIES, PROPERTY_TYPES, SECTOARE, ZONES } from './constants'
import { suspectedDemoReasons } from './demo-detection'

/**
 * Listing CSV import/export (Phase 36).
 *
 * Export serialises the caller's own managed listings (the exact rows
 * `fetchManagedProperties` returned — never the public catalogue, never
 * demo rows mixed in unlabelled: suspected-demo rows carry
 * `demo_suspect=da` plus the heuristic reasons, because Supabase has no
 * is_demo column and suspicion is all we honestly have).
 *
 * Import is a dry-run first: parse + validate every row, flag
 * duplicates (inside the file and against the caller's existing
 * listings), and only then create the valid, non-duplicate rows one by
 * one through the same insert the publish form uses. There is no
 * all-or-nothing transaction across rows and the UI must not claim
 * one: each row reports its own created/failed outcome.
 *
 * Spreadsheet formula injection: string cells whose first
 * non-whitespace character is one of `= + - @ | %` (or that start with
 * a tab/CR) are prefixed with an apostrophe on export; the importer
 * strips exactly that escape back off, so a title like "=Casa" round
 * trips. Numeric cells are emitted as validated numbers, never escaped.
 */

export const MAX_LISTING_IMPORT_ROWS = 50
export const MAX_LISTING_IMPORT_CHARS = 1_000_000

export const LISTING_CSV_COLUMNS = [
  'id',
  'slug',
  'title',
  'description',
  'type',
  'transaction',
  'price',
  'currency',
  'area_sqm',
  'rooms',
  'bathrooms',
  'floor',
  'total_floors',
  'year_built',
  'address',
  'zone',
  'sector',
  'city',
  'lat',
  'lng',
  'status',
  'featured',
  'cover_image_url',
  'gallery_urls',
  'created_at',
  'updated_at',
  'demo_suspect',
  'demo_reasons',
] as const

export type ListingCsvColumn = (typeof LISTING_CSV_COLUMNS)[number]

/** Columns a file must provide (header aliases accepted) to import. */
export const REQUIRED_IMPORT_COLUMNS: readonly ListingCsvColumn[] = [
  'title',
  'description',
  'type',
  'transaction',
  'price',
  'area_sqm',
  'address',
  'zone',
  'sector',
]

/** One managed listing in export shape. Absent values export empty. */
export interface ListingCsvExportInput {
  id: string
  slug?: string | null
  title: string
  description?: string | null
  type?: string | null
  transaction?: string | null
  price?: number | string | null
  currency?: string | null
  areaSqm?: number | string | null
  rooms?: number | string | null
  bathrooms?: number | string | null
  floor?: number | string | null
  totalFloors?: number | string | null
  yearBuilt?: number | string | null
  address?: string | null
  zone?: string | null
  sector?: string | null
  city?: string | null
  lat?: number | null
  lng?: number | null
  status?: string | null
  featured?: boolean | null
  coverUrl?: string | null
  galleryUrls?: readonly string[] | null
  createdAt?: string | null
  updatedAt?: string | null
  /** True only for built-in demo catalogue rows. */
  isDemo?: boolean
}

/** A validated row, ready for the existing create insert. */
export interface ListingImportDraft {
  title: string
  description: string
  /** Form type label (e.g. "Apartament"), as the publish form holds it. */
  type: string
  transaction: 'VANZARE' | 'INCHIRIERE'
  price: number
  currency: string
  areaSqm: number
  rooms: number
  bathrooms: number
  floor: number | null
  totalFloors: number | null
  yearBuilt: number | null
  address: string
  zone: string
  sector: string
  city: string
  lat: number | null
  lng: number | null
  coverUrl: string | null
  galleryUrls: string[]
}

export interface ListingImportRowError {
  field: string
  message: string
}

export type ListingImportRowStatus = 'valid' | 'invalid' | 'duplicate'

export interface ListingImportRowPreview {
  /** 1-based data row number (header excluded). */
  rowNumber: number
  status: ListingImportRowStatus
  errors: ListingImportRowError[]
  warnings: string[]
  /** Present only when status is 'valid'. */
  draft: ListingImportDraft | null
  /** Human label for lists: title if present, else "Rândul N". */
  label: string
}

export interface ListingImportPreview {
  /** File-level problems; when non-empty nothing is importable. */
  fileErrors: string[]
  /** Header names present in the file but not recognised. */
  ignoredColumns: string[]
  rows: ListingImportRowPreview[]
  summary: {
    total: number
    valid: number
    invalid: number
    duplicate: number
  }
}

/** Existing own listing, for duplicate detection. */
export interface ExistingListingRef {
  id?: string | null
  slug?: string | null
  title?: string | null
  address?: string | null
}

export interface ListingImportRowResult {
  rowNumber: number
  label: string
  outcome: 'created' | 'failed'
  /** Created listing id, only on success. */
  propertyId: string | null
  /** Failure reason, only on failure. */
  message: string | null
}

const FORMULA_TRIGGER = /^[=+\-@|%]/

export function escapeCsvCell(value: string): string {
  const needsEscape = /^[\t\r]/.test(value) || FORMULA_TRIGGER.test(value.replace(/^\s+/, ''))
  const guarded = needsEscape ? `'${value}` : value
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded
}

function unescapeImportedCell(value: string): string {
  // Undo exactly the export escape: leading apostrophe before a
  // formula trigger (optionally after whitespace we preserved).
  return value.replace(/^'(?=[\t\r]|\s*[=+\-@|%])/, '')
}

function numericCell(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return ''
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? String(parsed) : escapeCsvCell(String(value))
}

export function buildListingCsv(listings: readonly ListingCsvExportInput[]): string {
  const lines = [LISTING_CSV_COLUMNS.join(',')]
  for (const listing of listings) {
    const gallery = listing.galleryUrls ?? []
    const demoReasons = listing.isDemo
      ? ['catalog demo încorporat']
      : suspectedDemoReasons({
          slug: listing.slug,
          title: listing.title,
          description: listing.description,
          cover_image_url: listing.coverUrl,
          gallery_urls: [...gallery],
          created_at: listing.createdAt,
        })
    const cells: Record<ListingCsvColumn, string> = {
      id: escapeCsvCell(listing.id),
      slug: escapeCsvCell(listing.slug ?? ''),
      title: escapeCsvCell(listing.title),
      description: escapeCsvCell(listing.description ?? ''),
      type: escapeCsvCell(listing.type ?? ''),
      transaction: escapeCsvCell(listing.transaction ?? ''),
      price: numericCell(listing.price),
      currency: escapeCsvCell(listing.currency ?? ''),
      area_sqm: numericCell(listing.areaSqm),
      rooms: numericCell(listing.rooms),
      bathrooms: numericCell(listing.bathrooms),
      floor: numericCell(listing.floor),
      total_floors: numericCell(listing.totalFloors),
      year_built: numericCell(listing.yearBuilt),
      address: escapeCsvCell(listing.address ?? ''),
      zone: escapeCsvCell(listing.zone ?? ''),
      sector: escapeCsvCell(listing.sector ?? ''),
      city: escapeCsvCell(listing.city ?? ''),
      lat: numericCell(listing.lat),
      lng: numericCell(listing.lng),
      status: escapeCsvCell(listing.status ?? ''),
      featured: listing.featured ? 'da' : 'nu',
      cover_image_url: escapeCsvCell(listing.coverUrl ?? ''),
      gallery_urls: escapeCsvCell(gallery.join(' | ')),
      created_at: escapeCsvCell(listing.createdAt ?? ''),
      updated_at: escapeCsvCell(listing.updatedAt ?? ''),
      demo_suspect: demoReasons.length > 0 ? 'da' : 'nu',
      demo_reasons: escapeCsvCell(demoReasons.join('; ')),
    }
    lines.push(LISTING_CSV_COLUMNS.map((column) => cells[column]).join(','))
  }
  // BOM so Excel renders Romanian diacritics; CRLF per RFC 4180.
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

/** Header-only template; deliberately no example row to import by accident. */
export function listingImportTemplateCsv(): string {
  return `\uFEFF${LISTING_CSV_COLUMNS.join(',')}\r\n`
}

// ─── Parsing ──────────────────────────────────────────────────────────

interface ParsedCsv {
  rows: string[][]
  error: string | null
}

function detectDelimiter(headerLine: string): ',' | ';' {
  const commas = headerLine.split(',').length
  const semicolons = headerLine.split(';').length
  return semicolons > commas ? ';' : ','
}

export function parseCsvText(text: string): ParsedCsv & { delimiter: ',' | ';' } {
  const body = text.replace(/^\uFEFF/, '')
  const firstLineEnd = body.search(/[\r\n]/)
  const headerLine = firstLineEnd === -1 ? body : body.slice(0, firstLineEnd)
  const delimiter = detectDelimiter(headerLine)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  let cellStarted = false

  const endCell = () => {
    row.push(cell)
    cell = ''
    cellStarted = false
  }
  const endRow = () => {
    endCell()
    rows.push(row)
    row = []
  }

  for (let i = 0; i < body.length; i += 1) {
    const char = body[i]
    if (inQuotes) {
      if (char === '"') {
        if (body[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        cell += char
      }
      continue
    }
    if (char === '"' && !cellStarted) {
      inQuotes = true
      cellStarted = true
    } else if (char === delimiter) {
      endCell()
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && body[i + 1] === '\n') i += 1
      endRow()
    } else {
      cell += char
      cellStarted = true
    }
  }
  if (inQuotes) {
    return { rows: [], delimiter, error: 'Fișierul are un câmp între ghilimele neînchis.' }
  }
  if (cellStarted || cell.length > 0 || row.length > 0) endRow()
  return { rows, delimiter, error: null }
}

function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
}

const HEADER_ALIASES: Record<string, ListingCsvColumn> = {
  id: 'id',
  slug: 'slug',
  title: 'title',
  titlu: 'title',
  description: 'description',
  descriere: 'description',
  type: 'type',
  tip: 'type',
  tip_proprietate: 'type',
  transaction: 'transaction',
  tranzactie: 'transaction',
  transaction_type: 'transaction',
  price: 'price',
  pret: 'price',
  currency: 'currency',
  moneda: 'currency',
  area_sqm: 'area_sqm',
  area: 'area_sqm',
  suprafata: 'area_sqm',
  suprafata_mp: 'area_sqm',
  rooms: 'rooms',
  camere: 'rooms',
  nr_camere: 'rooms',
  bathrooms: 'bathrooms',
  bai: 'bathrooms',
  nr_bai: 'bathrooms',
  floor: 'floor',
  etaj: 'floor',
  total_floors: 'total_floors',
  etaje: 'total_floors',
  total_etaje: 'total_floors',
  year_built: 'year_built',
  an_constructie: 'year_built',
  address: 'address',
  adresa: 'address',
  zone: 'zone',
  zona: 'zone',
  sector: 'sector',
  city: 'city',
  oras: 'city',
  lat: 'lat',
  latitudine: 'lat',
  lng: 'lng',
  longitudine: 'lng',
  status: 'status',
  featured: 'featured',
  evidentiat: 'featured',
  cover_image_url: 'cover_image_url',
  cover_url: 'cover_image_url',
  imagine_coperta: 'cover_image_url',
  gallery_urls: 'gallery_urls',
  galerie: 'gallery_urls',
  imagini: 'gallery_urls',
  created_at: 'created_at',
  updated_at: 'updated_at',
  demo_suspect: 'demo_suspect',
  demo_reasons: 'demo_reasons',
}

const TYPE_ALIASES: Record<string, string> = {
  apartment: 'Apartament',
  apartament: 'Apartament',
  apartament_nou: 'Apartament Nou',
  garsoniera: 'Garsoniera',
  studio: 'Studio',
  house: 'Casa',
  casa: 'Casa',
  villa: 'Vila',
  vila: 'Vila',
  land: 'Teren',
  teren: 'Teren',
  commercial: 'Spatiu Comercial',
  spatiu_comercial: 'Spatiu Comercial',
  office: 'Birou',
  birou: 'Birou',
  depozit: 'Depozit',
  warehouse: 'Depozit',
  pensiune: 'Pensiune',
}

const TRANSACTION_ALIASES: Record<string, 'VANZARE' | 'INCHIRIERE'> = {
  vanzare: 'VANZARE',
  sale: 'VANZARE',
  inchiriere: 'INCHIRIERE',
  rent: 'INCHIRIERE',
  rental: 'INCHIRIERE',
}

/**
 * Parse a Romanian/English formatted number. `120.000` / `120,000` as a
 * price is thousands-grouped; `85,5` as an area is a decimal comma;
 * `1.250,50` and `1,250.50` both resolve by their last separator.
 */
export function parseLocalizedNumber(
  raw: string,
  kind: 'price' | 'measure' | 'coordinate',
): number | null {
  const cleaned = raw.replace(/[\s\u00A0]/g, '').replace(/(eur|ron|usd|lei|€|\$)$/i, '')
  if (!/^-?\d+([.,]\d+)?([.,]\d+)*$/.test(cleaned)) return null
  const hasDot = cleaned.includes('.')
  const hasComma = cleaned.includes(',')
  if (hasDot && hasComma) {
    const decimal = cleaned.lastIndexOf('.') > cleaned.lastIndexOf(',') ? '.' : ','
    const thousands = decimal === '.' ? ',' : '.'
    const normalized = cleaned.split(thousands).join('').replace(decimal, '.')
    const parsed = Number(normalized)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (!hasDot && !hasComma) return Number(cleaned)
  const separator = hasDot ? '.' : ','
  const parts = cleaned.split(separator)
  const groupedThousands =
    parts.length > 1 && parts.slice(1).every((part) => part.length === 3)
  if (groupedThousands && (kind === 'price' || parts.length > 2)) {
    return Number(parts.join(''))
  }
  if (parts.length > 2) return null
  const parsed = Number(parts.join('.'))
  return Number.isFinite(parsed) ? parsed : null
}

function parseOptionalInteger(
  raw: string,
  field: string,
  label: string,
  errors: ListingImportRowError[],
): number | null {
  if (!raw) return null
  const parsed = parseLocalizedNumber(raw, 'measure')
  if (parsed === null || !Number.isInteger(parsed) || parsed < 0) {
    errors.push({ field, message: `${label} trebuie să fie un număr întreg ≥ 0.` })
    return null
  }
  return parsed
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function duplicateKey(title: string, address: string): string {
  return `${normalizeKey(title)}|${normalizeKey(address)}`
}

export interface ListingImportOptions {
  currentYear?: number
}

/**
 * Dry-run: parse and validate a CSV file against the caller's existing
 * listings. Creates nothing.
 */
export function previewListingImport(
  text: string,
  existing: readonly ExistingListingRef[],
  options: ListingImportOptions = {},
): ListingImportPreview {
  const empty: ListingImportPreview = {
    fileErrors: [],
    ignoredColumns: [],
    rows: [],
    summary: { total: 0, valid: 0, invalid: 0, duplicate: 0 },
  }
  if (text.length > MAX_LISTING_IMPORT_CHARS) {
    return { ...empty, fileErrors: ['Fișierul depășește 1 MB. Împarte-l în fișiere mai mici.'] }
  }
  const parsed = parseCsvText(text)
  if (parsed.error) return { ...empty, fileErrors: [parsed.error] }
  const nonEmpty = parsed.rows.filter((row) => row.some((cell) => cell.trim().length > 0))
  if (nonEmpty.length === 0) {
    return { ...empty, fileErrors: ['Fișierul este gol.'] }
  }

  const header = (nonEmpty[0] ?? []).map((cell) => cell.trim())
  const columnIndex = new Map<ListingCsvColumn, number>()
  const ignoredColumns: string[] = []
  header.forEach((name, index) => {
    const column = HEADER_ALIASES[normalizeKey(name)]
    if (!column) {
      if (name) ignoredColumns.push(name)
    } else if (!columnIndex.has(column)) {
      columnIndex.set(column, index)
    }
  })
  const missing = REQUIRED_IMPORT_COLUMNS.filter((column) => !columnIndex.has(column))
  if (missing.length > 0) {
    return {
      ...empty,
      ignoredColumns,
      fileErrors: [`Lipsesc coloanele obligatorii: ${missing.join(', ')}.`],
    }
  }

  const currentYear = options.currentYear ?? new Date().getFullYear()
  const existingIds = new Set(existing.map((item) => item.id).filter(Boolean))
  const existingSlugs = new Set(
    existing.map((item) => (item.slug ? normalizeKey(item.slug) : '')).filter(Boolean),
  )
  const existingKeys = new Set(
    existing
      .filter((item) => item.title && item.address)
      .map((item) => duplicateKey(item.title as string, item.address as string)),
  )
  const seenInFile = new Set<string>()
  const seenIdsInFile = new Set<string>()

  const rows: ListingImportRowPreview[] = nonEmpty.slice(1).map((cells, offset) => {
    const rowNumber = offset + 1
    const get = (column: ListingCsvColumn): string => {
      const index = columnIndex.get(column)
      return index === undefined ? '' : unescapeImportedCell((cells[index] ?? '').trim())
    }
    const errors: ListingImportRowError[] = []
    const warnings: string[] = []
    const title = get('title')
    const label = title || `Rândul ${rowNumber}`

    if (cells.length > header.length) {
      errors.push({
        field: 'row',
        message: `Rândul are ${cells.length} câmpuri, antetul are ${header.length}. Verifică ghilimelele.`,
      })
    }
    if (rowNumber > MAX_LISTING_IMPORT_ROWS) {
      errors.push({
        field: 'row',
        message: `Depășește limita de ${MAX_LISTING_IMPORT_ROWS} de rânduri per import.`,
      })
    }

    if (!title) errors.push({ field: 'title', message: 'Titlul lipsește.' })
    if (title.length > 80) {
      errors.push({ field: 'title', message: 'Titlul depășește 80 de caractere (limita formularului).' })
    }
    const description = get('description')
    if (!description) errors.push({ field: 'description', message: 'Descrierea lipsește.' })

    const type = TYPE_ALIASES[normalizeKey(get('type'))]
    if (!type || !(PROPERTY_TYPES as readonly string[]).includes(type)) {
      errors.push({
        field: 'type',
        message: `Tip necunoscut „${get('type')}”. Valori acceptate: ${PROPERTY_TYPES.join(', ')} (sau APARTMENT/HOUSE/VILLA/LAND/COMMERCIAL/OFFICE).`,
      })
    }
    const isLand = type === 'Teren'

    const transaction = TRANSACTION_ALIASES[normalizeKey(get('transaction'))]
    if (!transaction) {
      errors.push({ field: 'transaction', message: 'Tranzacția trebuie să fie VANZARE sau INCHIRIERE.' })
    }

    const price = parseLocalizedNumber(get('price'), 'price')
    if (price === null || price <= 0) {
      errors.push({ field: 'price', message: 'Prețul trebuie să fie un număr mai mare decât 0.' })
    }
    const currencyRaw = get('currency').toUpperCase() || 'EUR'
    const currency = currencyRaw === 'LEI' ? 'RON' : currencyRaw
    if (!(CURRENCIES as readonly string[]).includes(currency)) {
      errors.push({ field: 'currency', message: `Moneda trebuie să fie una dintre ${CURRENCIES.join(', ')}.` })
    }

    const areaSqm = parseLocalizedNumber(get('area_sqm'), 'measure')
    if (areaSqm === null || areaSqm <= 0) {
      errors.push({ field: 'area_sqm', message: 'Suprafața trebuie să fie un număr mai mare decât 0.' })
    }

    let rooms = 0
    if (isLand) {
      if (get('rooms')) warnings.push('Camerele sunt ignorate pentru teren.')
    } else {
      const parsedRooms = parseLocalizedNumber(get('rooms'), 'measure')
      if (parsedRooms === null || !Number.isInteger(parsedRooms) || parsedRooms <= 0) {
        errors.push({ field: 'rooms', message: 'Numărul de camere trebuie să fie un întreg mai mare decât 0.' })
      } else {
        rooms = parsedRooms
      }
    }

    const bathrooms = parseOptionalInteger(get('bathrooms'), 'bathrooms', 'Numărul de băi', errors) ?? 0
    const floor = parseOptionalInteger(get('floor'), 'floor', 'Etajul', errors)
    const totalFloors = parseOptionalInteger(get('total_floors'), 'total_floors', 'Totalul de etaje', errors)
    if (floor !== null && totalFloors !== null && floor > totalFloors) {
      errors.push({ field: 'floor', message: 'Etajul nu poate depăși totalul de etaje.' })
    }
    const yearBuilt = parseOptionalInteger(get('year_built'), 'year_built', 'Anul construcției', errors)
    if (yearBuilt !== null && (yearBuilt < 1800 || yearBuilt > currentYear)) {
      errors.push({ field: 'year_built', message: `Anul construcției trebuie să fie între 1800 și ${currentYear}.` })
    }

    const address = get('address')
    if (!address) errors.push({ field: 'address', message: 'Adresa lipsește.' })
    const zone = get('zone')
    if (!zone) errors.push({ field: 'zone', message: 'Zona lipsește.' })
    if (zone && !(ZONES as readonly string[]).some((known) => normalizeKey(known) === normalizeKey(zone))) {
      warnings.push(`Zona „${zone}” nu este în lista standard; anunțul va apărea cu zona exact așa cum ai scris-o.`)
    }
    const sectorRaw = get('sector')
    const sectorMatch = sectorRaw.match(/([1-6])/)
    const sector = sectorMatch ? `Sector ${sectorMatch[1]}` : ''
    if (!sector || !(SECTOARE as readonly string[]).includes(sector)) {
      errors.push({ field: 'sector', message: 'Sectorul trebuie să fie Sector 1–6.' })
    }
    const city = get('city') || 'București'

    const latRaw = get('lat')
    const lngRaw = get('lng')
    let lat: number | null = null
    let lng: number | null = null
    if (Boolean(latRaw) !== Boolean(lngRaw)) {
      errors.push({ field: 'lat', message: 'Latitudinea și longitudinea se completează împreună sau deloc.' })
    } else if (latRaw && lngRaw) {
      lat = parseLocalizedNumber(latRaw, 'coordinate')
      lng = parseLocalizedNumber(lngRaw, 'coordinate')
      if (lat === null || lat < -90 || lat > 90 || lng === null || lng < -180 || lng > 180) {
        errors.push({ field: 'lat', message: 'Coordonatele sunt în afara intervalului valid.' })
        lat = null
        lng = null
      }
    }

    const galleryUrls = get('gallery_urls')
      .split(/[|;]/)
      .map((url) => url.trim())
      .filter(Boolean)
    if (galleryUrls.length > 20) {
      errors.push({ field: 'gallery_urls', message: 'Maximum 20 de fotografii per anunț.' })
    }
    const badGallery = galleryUrls.filter((url) => !isHttpUrl(url))
    if (badGallery.length > 0) {
      errors.push({
        field: 'gallery_urls',
        message: 'Fotografiile trebuie să fie URL-uri http(s) publice; fișierele locale și data: nu se importă.',
      })
    }
    const coverUrl = get('cover_image_url') || galleryUrls[0] || null
    if (coverUrl && !isHttpUrl(coverUrl)) {
      errors.push({ field: 'cover_image_url', message: 'Imaginea de copertă trebuie să fie un URL http(s) public.' })
    }
    if (galleryUrls.length === 0 && !coverUrl) {
      warnings.push('Fără fotografie: anunțul se publică fără copertă, ca în formular.')
    }

    const featuredRaw = normalizeKey(get('featured'))
    if (['da', 'true', '1', 'yes'].includes(featuredRaw)) {
      warnings.push('„Evidențiat” nu se importă; anunțul pornește neevidențiat.')
    }
    const statusRaw = get('status')
    if (statusRaw && normalizeKey(statusRaw) !== 'published') {
      warnings.push(`Statusul din fișier („${statusRaw}”) este ignorat: importul publică, ca formularul de publicare.`)
    }
    if (normalizeKey(get('demo_suspect')) === 'da') {
      warnings.push('Rândul este marcat demo_suspect=da în fișier; verifică-l înainte de import.')
    }

    // Duplicate detection runs even for otherwise-valid rows; an
    // invalid row stays invalid (its errors are the actionable part).
    const rowId = get('id')
    const rowSlug = get('slug')
    const key = title && address ? duplicateKey(title, address) : ''
    let duplicateReason: string | null = null
    if (rowId && existingIds.has(rowId)) duplicateReason = 'Id-ul există deja în proprietățile tale.'
    else if (rowId && seenIdsInFile.has(rowId)) duplicateReason = 'Id-ul se repetă în fișier.'
    else if (rowSlug && existingSlugs.has(normalizeKey(rowSlug))) {
      duplicateReason = 'Slug-ul există deja în proprietățile tale.'
    } else if (key && existingKeys.has(key)) {
      duplicateReason = 'Ai deja un anunț cu același titlu și aceeași adresă.'
    } else if (key && seenInFile.has(key)) {
      duplicateReason = 'Titlul și adresa se repetă în fișier.'
    }
    if (rowId) seenIdsInFile.add(rowId)
    if (key) seenInFile.add(key)

    if (errors.length > 0) {
      return { rowNumber, status: 'invalid' as const, errors, warnings, draft: null, label }
    }
    if (duplicateReason) {
      return {
        rowNumber,
        status: 'duplicate' as const,
        errors: [{ field: 'duplicate', message: duplicateReason }],
        warnings,
        draft: null,
        label,
      }
    }
    return {
      rowNumber,
      status: 'valid' as const,
      errors: [],
      warnings,
      label,
      draft: {
        title,
        description,
        type: type as string,
        transaction: transaction as 'VANZARE' | 'INCHIRIERE',
        price: price as number,
        currency,
        areaSqm: areaSqm as number,
        rooms,
        bathrooms,
        floor,
        totalFloors,
        yearBuilt,
        address,
        zone,
        sector,
        city,
        lat,
        lng,
        coverUrl,
        galleryUrls,
      },
    }
  })

  return {
    fileErrors: [],
    ignoredColumns,
    rows,
    summary: {
      total: rows.length,
      valid: rows.filter((row) => row.status === 'valid').length,
      invalid: rows.filter((row) => row.status === 'invalid').length,
      duplicate: rows.filter((row) => row.status === 'duplicate').length,
    },
  }
}

/**
 * Create the valid rows one at a time through the caller's create
 * function (the existing publish insert). A failure never stops the
 * batch and never counts as success; invalid/duplicate rows are not
 * attempted.
 */
export async function runListingImport(
  preview: ListingImportPreview,
  create: (draft: ListingImportDraft) => Promise<{ id: string }>,
): Promise<ListingImportRowResult[]> {
  const results: ListingImportRowResult[] = []
  for (const row of preview.rows) {
    if (row.status !== 'valid' || !row.draft) continue
    try {
      const created = await create(row.draft)
      results.push({
        rowNumber: row.rowNumber,
        label: row.label,
        outcome: 'created',
        propertyId: created.id,
        message: null,
      })
    } catch (cause) {
      results.push({
        rowNumber: row.rowNumber,
        label: row.label,
        outcome: 'failed',
        propertyId: null,
        message: cause instanceof Error ? cause.message : 'Crearea a eșuat.',
      })
    }
  }
  return results
}

export const LISTING_IMPORT_HONESTY =
  'Importul publică anunțurile valide imediat, exact ca formularul de publicare — nu creează ciorne. ' +
  'Rândurile invalide și duplicatele sunt sărite și raportate, nu reparate automat. ' +
  'Dacă un rând eșuează la creare, celelalte continuă; rezultatul fiecărui rând este afișat separat. ' +
  'Fotografiile se importă doar ca URL-uri publice http(s); evidențierea și statusul din fișier nu se importă.'
