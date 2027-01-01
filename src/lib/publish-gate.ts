/**
 * Listing publish gate (Phase 104).
 *
 * What existed: the create form's readiness check
 * (property-publication-readiness.ts) required the core fields, but
 * photographs were explicitly optional, declared trust data was
 * optional and saved *after* the row was already PUBLISHED (a failed
 * trust save still left a live listing), the admin status flip to
 * PUBLISHED had no completeness check at all, and the database had
 * no guard. A listing could go public with no photo, no responsible
 * person, no commission terms — the exact data the trust surfaces
 * then honestly report as missing.
 *
 * This gate is the single completeness decision, shared by:
 * - the create flow (blockers stop the submit; warnings must be
 *   acknowledged once, explicitly, before publishing anyway);
 * - the admin UPDATE_PROPERTY status flip to PUBLISHED (blockers
 *   return 422 with reasons; warnings ride along in the response);
 * - the database trigger in migration
 *   20270101010000_listing_publish_gate.sql (core + photo + price
 *   blockers only — trust columns arrive with an earlier queued
 *   migration, so the trigger does not reference them).
 *
 * Nothing is invented to pass the gate: missing data stays missing
 * and is named. Trust absence warns rather than blocks because the
 * trust columns themselves are still queued for manual apply —
 * blocking on them would make publishing impossible until then,
 * while warning keeps the gap visible and acknowledged.
 */

import {
  trustFieldsFromSupabaseRow,
  validateTrustFields,
  type PropertyTrustFields,
  type TrustFormFields,
} from './trust-fields'

export interface PublishGateIssue {
  id: string
  /** Romanian reason shown to the publisher/admin, with diacritics. */
  message: string
}

export interface PublishGateResult {
  canPublish: boolean
  blockers: PublishGateIssue[]
  warnings: PublishGateIssue[]
  summary: string
}

export interface PublishGateInput {
  title: string
  description: string
  type: string
  transaction: string
  price: number | null
  currency: string
  areaSqm: number | null
  rooms: number | null
  zone: string
  sector: string
  address: string
  lat: number | null
  lng: number | null
  photoCount: number
  yearBuilt: number | null
  /** Declared trust data; null = not declared / not readable. */
  trust: PropertyTrustFields | null
  /** False when trust columns do not exist yet (pre-migration). */
  trustKnown: boolean
}

const VALID_TRANSACTIONS = new Set([
  'VANZARE', 'VÂNZARE', 'SALE', 'INCHIRIERE', 'ÎNCHIRIERE', 'RENT',
])
const VALID_CURRENCIES = new Set(['EUR', 'RON'])

function isLand(type: string): boolean {
  const normalized = type.toLocaleLowerCase('ro-RO')
  return normalized === 'land' || normalized.includes('teren')
}

export function assessPublishGate(input: PublishGateInput): PublishGateResult {
  const blockers: PublishGateIssue[] = []
  const warnings: PublishGateIssue[] = []
  const block = (id: string, message: string) => blockers.push({ id, message })
  const warn = (id: string, message: string) => warnings.push({ id, message })
  const land = isLand(input.type)

  if (input.title.trim().length < 10) {
    block('title', 'Titlul lipsește sau este prea scurt (minimum 10 caractere).')
  }
  if (input.description.trim().length < 40) {
    block('description', 'Descrierea lipsește sau este prea scurtă (minimum 40 de caractere) — cumpărătorul nu are pe ce să decidă.')
  } else if (input.description.trim().length < 160) {
    warn('description-depth', 'Descrierea este scurtă; sub 160 de caractere anunțul rămâne greu de comparat.')
  }
  if (!input.type.trim()) block('type', 'Tipul proprietății lipsește.')
  if (!VALID_TRANSACTIONS.has(input.transaction.trim().toUpperCase())) {
    block('transaction', 'Tipul tranzacției (vânzare/închiriere) lipsește sau nu este recunoscut.')
  }
  if (input.price === null || !Number.isFinite(input.price) || input.price <= 0) {
    block('price', 'Prețul lipsește sau nu este pozitiv — un anunț public fără preț real induce în eroare.')
  }
  if (!VALID_CURRENCIES.has(input.currency.trim().toUpperCase())) {
    block('currency', 'Moneda prețului lipsește sau nu este EUR/RON.')
  }
  if (input.areaSqm === null || !Number.isFinite(input.areaSqm) || input.areaSqm <= 0) {
    block('area', 'Suprafața lipsește sau nu este pozitivă.')
  }
  if (!land && (input.rooms === null || !Number.isInteger(input.rooms) || input.rooms <= 0)) {
    block('rooms', 'Numărul de camere lipsește sau nu este un întreg pozitiv.')
  }
  if (!input.zone.trim() || !input.address.trim()) {
    block('location', 'Zona sau adresa lipsește — localizarea textuală este obligatorie.')
  }
  if (!input.sector.trim()) {
    warn('sector', 'Sectorul nu este completat; filtrele pe sector nu vor găsi anunțul.')
  }
  if (input.photoCount <= 0) {
    block('photos', 'Anunțul nu are nicio fotografie. Publicarea fără imagini reale este blocată — nu folosim imagini de stoc sau generate ca înlocuitor.')
  } else if (input.photoCount < 5) {
    warn('gallery-depth', `Galeria are ${input.photoCount} ${input.photoCount === 1 ? 'fotografie' : 'fotografii'}; sub 5, prima evaluare a clientului rămâne incompletă.`)
  }
  const hasPin =
    input.lat !== null && input.lng !== null
    && Number.isFinite(input.lat) && Number.isFinite(input.lng)
    && !(input.lat === 0 && input.lng === 0)
  if (!hasPin) {
    warn('map-pin', 'Pinul pe hartă nu este confirmat; căutarea pe hartă și naveta nu pot folosi anunțul corect.')
  }
  if (!land && input.yearBuilt === null) {
    warn('year-built', 'Anul construcției nu este completat.')
  }

  // Declared trust data: warn, never fabricate, never silently pass.
  if (!input.trustKnown) {
    warn('trust-unknown',
      'Datele de transparență nu pot fi verificate pe această instalare (migrarea câmpurilor de încredere nu este aplicată) — anunțul se publică fără ele, etichetat ca atare.')
  } else {
    const trust = input.trust ?? {}
    if (!trust.responsibleName || !trust.responsibleRole) {
      warn('trust-responsible',
        'Responsabilul anunțului (nume + rol proprietar/agent) nu este declarat — clientul nu știe cu cine vorbește.')
    }
    if (!trust.commissionType) {
      warn('trust-commission',
        'Comisionul nu este declarat (procent, sumă fixă sau „fără comision") — costul total rămâne neclar pentru client.')
    }
    if (!land && !trust.energyClass) {
      warn('trust-energy', 'Clasa energetică nu este declarată.')
    }
    if (!trust.cadastreStatus) {
      warn('trust-cadastre', 'Situația cadastrală (intabulare) nu este declarată.')
    }
    if (!trust.documentsStatus) {
      warn('trust-documents', 'Disponibilitatea documentelor nu este declarată.')
    }
    if (!land && (trust.monthlyCosts === null || trust.monthlyCosts === undefined)) {
      warn('trust-monthly-costs', 'Costurile lunare de întreținere nu sunt declarate.')
    }
  }

  const canPublish = blockers.length === 0
  const summary = !canPublish
    ? `Publicarea este blocată: ${blockers.map((issue) => issue.message).join(' ')}`
    : warnings.length > 0
      ? `Anunțul poate fi publicat, dar cu ${warnings.length} ${warnings.length === 1 ? 'lipsă semnalată' : 'lipse semnalate'}: ${warnings.map((issue) => issue.message).join(' ')}`
      : 'Anunțul este complet pentru publicare: date de bază, fotografii și transparență declarată.'
  return { canPublish, blockers, warnings, summary }
}

/** Form shape the create flow submits (strings, as typed). */
export interface PublishGateFormLike {
  title: string
  description: string
  type: string
  transaction: string
  price: string
  currency: string
  areaSqm: string
  rooms: string
  zone: string
  sector: string
  address: string
  lat: number | null
  lng: number | null
  coverUrl: string
  galleryUrls: readonly string[]
  yearBuilt: string
  trust: TrustFormFields
}

function numberOrNull(value: string): number | null {
  if (!value.trim()) return null
  const parsed = Number(value.replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : null
}

export function publishGateInputFromForm(form: PublishGateFormLike): PublishGateInput {
  const trustValidation = validateTrustFields(form.trust)
  const photos = new Set(
    [...form.galleryUrls, form.coverUrl].map((url) => url.trim()).filter(Boolean),
  )
  return {
    title: form.title,
    description: form.description,
    type: form.type,
    transaction: form.transaction,
    price: numberOrNull(form.price),
    currency: form.currency,
    areaSqm: numberOrNull(form.areaSqm),
    rooms: numberOrNull(form.rooms),
    zone: form.zone,
    sector: form.sector,
    address: form.address,
    lat: form.lat,
    lng: form.lng,
    photoCount: photos.size,
    yearBuilt: numberOrNull(form.yearBuilt),
    trust: trustValidation.ok ? trustValidation.value : null,
    trustKnown: true,
  }
}

/** Explicit row shape for a stored property (admin status flip). */
export interface PublishGateRow {
  title?: unknown
  description?: unknown
  type?: unknown
  transaction_type?: unknown
  price?: unknown
  currency?: unknown
  area_sqm?: unknown
  rooms?: unknown
  zone?: unknown
  sector?: unknown
  address?: unknown
  lat?: unknown
  lng?: unknown
  cover_image_url?: unknown
  gallery_urls?: unknown
  year_built?: unknown
  [key: string]: unknown
}

function textOrEmpty(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function rowNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function rowPhotoCount(row: PublishGateRow): number {
  const urls = new Set<string>()
  const gallery = row.gallery_urls
  if (Array.isArray(gallery)) {
    for (const entry of gallery) {
      if (typeof entry === 'string' && entry.trim()) urls.add(entry.trim())
    }
  } else if (typeof gallery === 'string' && gallery.trim()) {
    try {
      const parsed: unknown = JSON.parse(gallery)
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (typeof entry === 'string' && entry.trim()) urls.add(entry.trim())
        }
      }
    } catch {
      // A non-JSON gallery string is not evidence of a photo.
    }
  }
  const cover = textOrEmpty(row.cover_image_url).trim()
  if (cover) urls.add(cover)
  return urls.size
}

export function publishGateInputFromRow(
  row: PublishGateRow,
  trustKnown: boolean,
): PublishGateInput {
  return {
    title: textOrEmpty(row.title),
    description: textOrEmpty(row.description),
    type: textOrEmpty(row.type),
    transaction: textOrEmpty(row.transaction_type),
    price: rowNumber(row.price),
    currency: textOrEmpty(row.currency),
    areaSqm: rowNumber(row.area_sqm),
    rooms: rowNumber(row.rooms),
    zone: textOrEmpty(row.zone),
    sector: textOrEmpty(row.sector),
    address: textOrEmpty(row.address),
    lat: rowNumber(row.lat),
    lng: rowNumber(row.lng),
    photoCount: rowPhotoCount(row),
    yearBuilt: rowNumber(row.year_built),
    trust: trustKnown ? trustFieldsFromSupabaseRow(row) : null,
    trustKnown,
  }
}
