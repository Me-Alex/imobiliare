'use client'

import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { loadFromLS, saveToLS } from '@/lib/storage'
import type { AccountRole } from '@/lib/account-roles'
import type { UserProperty } from '@/lib/types'
import type { VirtualTour } from '@/lib/virtual-tours'
import {
  isTrustSchemaMissingError,
  TRUST_SELECT_COLUMNS,
  trustFieldsFromSupabaseRow,
  type PropertyTrustFields,
} from '@/lib/trust-fields'
import { uploadListingImages } from '@/lib/virtual-tour-publishing'
import type { ListingImportDraft } from '@/lib/listing-import-export'
import {
  hasAnyBlur,
  isBlurSchemaMissingError,
  sanitizeBlurUrls,
} from '@/lib/gallery-blur'

const PROPERTY_CACHE_PREFIX = 'hqs_managed_property_snapshot'

const MANAGED_PROPERTY_BASE_SELECT = `
  id,title,slug,description,type,transaction_type,price,currency,area_sqm,rooms,bathrooms,
  floor,total_floors,year_built,address,zone,sector,city,lat,lng,status,featured,cover_image_url,
  gallery_urls,owner_id,agent_id,created_at,updated_at,
  virtual_tours(id,status,provider,external_url,entry_scene_id,title)
`

/** Trust columns included once the Phase 5 migration is applied; callers
 * retry with the base select pre-migration (honest absence, no crash). */
const MANAGED_PROPERTY_SELECT = MANAGED_PROPERTY_BASE_SELECT.replace(
  'gallery_urls,owner_id,agent_id,created_at,updated_at,',
  `gallery_urls,gallery_blur_urls,amenities,owner_id,agent_id,created_at,updated_at,${TRUST_SELECT_COLUMNS.join(',')},`,
)

function isExtendedSelectMissingError(error: unknown): boolean {
  // Phase 43: amenities rides the extended select too, so a schema
  // without it retries on the base select and the coach states the
  // field was not loaded instead of scoring it as empty.
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error ?? '')
  return (
    isTrustSchemaMissingError(error)
    || isBlurSchemaMissingError(error)
    || /amenities/.test(message)
  )
}

interface ManagedVirtualTourRow {
  id: string
  status: string | null
  provider: VirtualTour['provider']
  external_url: string | null
  entry_scene_id: string | null
  title: string | null
}

interface ManagedPropertyRow {
  id: string
  title: string
  slug: string
  description: string | null
  type: string
  transaction_type: string | null
  price: number | string
  currency: string | null
  area_sqm: number | string | null
  rooms: number | null
  bathrooms: number | null
  floor: number | null
  total_floors: number | null
  year_built: number | null
  address: string | null
  zone: string | null
  sector: string | null
  city: string | null
  lat: number | null
  lng: number | null
  status: string
  featured: boolean | null
  cover_image_url: string | null
  gallery_urls: string[] | null
  amenities?: string[] | string | null
  gallery_blur_urls?: unknown
  owner_id: string | null
  agent_id: string | null
  created_at: string | null
  updated_at: string | null
  virtual_tours?: ManagedVirtualTourRow[] | ManagedVirtualTourRow | null
}

export interface ManagedPropertyUpdate {
  title: string
  description: string
  type: string
  transaction: string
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
  featured: boolean
  galleryUrls: string[]
  galleryBlurUrls?: (string | null)[]
  /** Phase 43: owner-edited amenities; omitted = leave stored value. */
  amenities?: string[]
}

function requireSupabaseConfiguration() {
  if (!isSupabaseConfigured) {
    throw new Error('Publicarea proprietatilor nu este configurata. Verifica setarile Supabase.')
  }
}

export function userPropertyCacheKey(userId: string): string {
  return `${PROPERTY_CACHE_PREFIX}:${userId}`
}

export function loadManagedPropertyCache(userId: string | null | undefined): UserProperty[] {
  if (!userId) return []
  const properties = loadFromLS<unknown>(userPropertyCacheKey(userId), [])
  return Array.isArray(properties) ? properties as UserProperty[] : []
}

export function saveManagedPropertyCache(userId: string, properties: UserProperty[]): void {
  saveToLS(userPropertyCacheKey(userId), properties)
}

export function toSupabasePropertyType(type: string): string {
  const normalized = type.toLocaleLowerCase('ro-RO')
  if (normalized.includes('teren')) return 'LAND'
  if (normalized.includes('birou')) return 'OFFICE'
  if (normalized.includes('comercial') || normalized.includes('depozit')) return 'COMMERCIAL'
  if (normalized.includes('vil') || normalized.includes('pensiune')) return 'VILLA'
  if (normalized.includes('cas')) return 'HOUSE'
  return 'APARTMENT'
}

function toFormPropertyType(type: string): string {
  switch (type) {
    case 'HOUSE': return 'Casa'
    case 'VILLA': return 'Vila'
    case 'LAND': return 'Teren'
    case 'COMMERCIAL': return 'Spatiu Comercial'
    case 'OFFICE': return 'Birou'
    default: return 'Apartament'
  }
}

function toManagedVirtualTour(value: ManagedPropertyRow['virtual_tours']): VirtualTour | null {
  const row = Array.isArray(value) ? value[0] : value
  if (!row || ['REJECTED', 'ARCHIVED'].includes(String(row.status))) return null

  return {
    id: row.id,
    provider: row.provider,
    status: row.status as VirtualTour['status'],
    title: row.title || 'Tur virtual',
    externalUrl: row.external_url,
    entrySceneId: row.entry_scene_id,
    scenes: [],
  }
}

export function toManagedUserProperty(value: unknown): UserProperty {
  const row = value as ManagedPropertyRow
  const price = Number(row.price) || 0
  const areaSqm = Number(row.area_sqm) || 0
  const galleryUrls = Array.isArray(row.gallery_urls) ? row.gallery_urls : []
  const coverUrl = row.cover_image_url || galleryUrls[0] || ''

  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description || '',
    type: toFormPropertyType(row.type),
    transaction: row.transaction_type || 'VANZARE',
    price,
    currency: row.currency || 'EUR',
    area_sqm: areaSqm,
    areaSqm,
    rooms: row.rooms || 0,
    bathrooms: row.bathrooms || 0,
    floor: row.floor,
    total_floors: row.total_floors,
    year_built: row.year_built,
    yearBuilt: row.year_built,
    address: row.address || '',
    zone: row.zone || '',
    sector: row.sector || '',
    city: row.city || '',
    lat: row.lat,
    lng: row.lng,
    featured: Boolean(row.featured),
    cover_url: coverUrl,
    coverUrl,
    gallery_urls: JSON.stringify(galleryUrls),
    galleryUrls,
    galleryBlurUrls: sanitizeBlurUrls(row.gallery_blur_urls, galleryUrls.length),
    amenities: row.amenities === undefined
      ? undefined
      : Array.isArray(row.amenities)
        ? row.amenities.filter((item): item is string => typeof item === 'string')
        : typeof row.amenities === 'string' && row.amenities.trim()
          ? row.amenities.split(',').map((item) => item.trim()).filter(Boolean)
          : [],
    virtual_tour: toManagedVirtualTour(row.virtual_tours),
    price_per_sqm: areaSqm > 0 ? Math.round(price / areaSqm) : null,
    status: row.status,
    ...trustFieldsFromSupabaseRow(row as unknown as Record<string, unknown>),
    owner_id: row.owner_id,
    agent_id: row.agent_id,
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
  }
}

export async function fetchManagedProperties(params: {
  userId: string
  role: Extract<AccountRole, 'OWNER' | 'AGENT' | 'ADMIN'>
}): Promise<UserProperty[]> {
  requireSupabaseConfiguration()

  const runQuery = (select: string) => {
    const query = supabase
      .from('properties')
      .select(select)
      .neq('status', 'ARCHIVED')
    const scopedQuery = params.role === 'ADMIN'
      ? query
      : query.eq(params.role === 'OWNER' ? 'owner_id' : 'agent_id', params.userId)
    return scopedQuery
      .order('updated_at', { ascending: false })
      .limit(200)
  }
  let { data, error } = await runQuery(MANAGED_PROPERTY_SELECT)
  if (error && isExtendedSelectMissingError(error)) {
    ;({ data, error } = await runQuery(MANAGED_PROPERTY_BASE_SELECT))
  }

  if (error) throw new Error(error.message)

  const properties = (data || []).map(toManagedUserProperty)
  saveManagedPropertyCache(params.userId, properties)
  return properties
}

/**
 * One property in edit-dialog shape (admin data-quality queue). Same
 * select + pre-migration retry as fetchManagedProperties, so gallery
 * blur placeholders stay aligned with the gallery on save.
 */
export async function fetchManagedPropertyById(propertyId: string): Promise<UserProperty | null> {
  requireSupabaseConfiguration()
  const runQuery = (select: string) => supabase
    .from('properties')
    .select(select)
    .eq('id', propertyId)
    .maybeSingle()
  let { data, error } = await runQuery(MANAGED_PROPERTY_SELECT)
  if (error && isExtendedSelectMissingError(error)) {
    ;({ data, error } = await runQuery(MANAGED_PROPERTY_BASE_SELECT))
  }
  if (error) throw new Error(error.message)
  return data ? toManagedUserProperty(data) : null
}

export async function updateManagedProperty(params: {
  propertyId: string
  userId: string
  values: ManagedPropertyUpdate
}): Promise<UserProperty> {
  requireSupabaseConfiguration()

  const galleryUrls = params.values.galleryUrls.some((url) => url.startsWith('data:'))
    ? await uploadListingImages({
        userId: params.userId,
        propertyId: params.propertyId,
        urls: params.values.galleryUrls,
      })
    : params.values.galleryUrls

  const payload: Record<string, unknown> = {
    title: params.values.title,
    description: params.values.description,
    type: toSupabasePropertyType(params.values.type),
    transaction_type: params.values.transaction,
    price: params.values.price,
    currency: params.values.currency,
    area_sqm: params.values.areaSqm,
    rooms: params.values.rooms,
    bathrooms: params.values.bathrooms,
    floor: params.values.floor,
    total_floors: params.values.totalFloors,
    year_built: params.values.yearBuilt,
    address: params.values.address,
    zone: params.values.zone,
    sector: params.values.sector,
    featured: params.values.featured,
    cover_image_url: galleryUrls[0] || null,
    gallery_urls: galleryUrls,
    updated_at: new Date().toISOString(),
  }

  const runUpdate = (body: Record<string, unknown>, select: string) => supabase
    .from('properties')
    .update(body)
    .eq('id', params.propertyId)
    .select(select)
    .single()

  const blurUrls = sanitizeBlurUrls(
    params.values.galleryBlurUrls,
    galleryUrls.length,
  )
  if (hasAnyBlur(blurUrls)) payload.gallery_blur_urls = blurUrls
  if (params.values.amenities !== undefined) payload.amenities = params.values.amenities

  let { data, error } = await runUpdate(payload, MANAGED_PROPERTY_SELECT)
  if (error && isExtendedSelectMissingError(error)) {
    // Pre-migration: drop the blur column and retry with the base
    // select — the edit itself must not fail over a placeholder.
    const { gallery_blur_urls: _dropped, amenities: _amenities, ...basePayload } = payload
    ;({ data, error } = await runUpdate(basePayload, MANAGED_PROPERTY_BASE_SELECT))
  }

  if (error || !data) throw new Error(error?.message || 'Proprietatea nu a putut fi actualizata.')
  return toManagedUserProperty(data)
}

/**
 * Declared trust fields are saved through the API route, never directly:
 * the server validates them, rejects verification fields, and checks
 * ownership (RLS + DB trigger are the second wall). Throws with the
 * server's Romanian message, including the pre-migration 503.
 */
export async function savePropertyTrustFields(params: {
  accessToken: string
  propertyId: string
  trust: PropertyTrustFields
}): Promise<PropertyTrustFields> {
  const response = await fetch('/api/properties/trust', {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ propertyId: params.propertyId, trust: params.trust }),
  })
  const payload = await response.json().catch(() => ({})) as {
    trust?: PropertyTrustFields
    error?: string
  }
  if (!response.ok) {
    throw new Error(payload.error || 'Datele de transparență nu au putut fi salvate.')
  }
  return payload.trust ?? {}
}

export async function archiveManagedProperty(propertyId: string): Promise<void> {
  requireSupabaseConfiguration()

  const { data, error } = await supabase
    .from('properties')
    .update({ status: 'ARCHIVED', updated_at: new Date().toISOString() })
    .eq('id', propertyId)
    .select('id')
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Proprietatea nu a fost gasita sau nu poate fi arhivata.')
}

function generateImportedSlug(title: string): string {
  const roMap: Record<string, string> = {
    'ă': 'a', 'â': 'a', 'î': 'i', 'ș': 's', 'ț': 't',
    'Ă': 'a', 'Â': 'a', 'Î': 'i', 'Ș': 's', 'Ț': 't',
  }
  const base = title
    .toLowerCase()
    .split('')
    .map((char) => roMap[char] || char)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `${base || 'proprietate'}-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`
}

/**
 * Create one imported listing (Phase 36) through the same insert the
 * publish form performs in adauga-proprietate: same payload fields,
 * same owner/agent assignment the RLS insert policy expects, status
 * PUBLISHED. Differences are stated, not hidden: no image upload
 * (gallery is public http(s) URLs only, validated in the dry-run), no
 * virtual tour, no trust fields, never featured. Throws with the
 * database message on failure so the caller can report the row.
 */
export async function createImportedListing(params: {
  userId: string
  email: string | null
  role: Extract<AccountRole, 'OWNER' | 'AGENT' | 'ADMIN'>
  draft: ListingImportDraft
}): Promise<{ id: string }> {
  requireSupabaseConfiguration()
  const propertyId = crypto.randomUUID()
  const { draft } = params
  const { error } = await supabase.from('properties').insert([{
    id: propertyId,
    title: draft.title,
    slug: generateImportedSlug(draft.title),
    description: draft.description,
    price: draft.price,
    currency: draft.currency,
    type: toSupabasePropertyType(draft.type),
    status: 'PUBLISHED',
    city: draft.city,
    address: draft.address,
    zone: draft.zone,
    sector: draft.sector,
    lat: draft.lat,
    lng: draft.lng,
    area_sqm: draft.areaSqm,
    rooms: draft.rooms,
    bathrooms: draft.bathrooms,
    featured: false,
    agent_id: params.role === 'OWNER' ? null : params.userId,
    agent_email: params.role === 'OWNER' ? null : params.email,
    owner_id: params.role === 'OWNER' ? params.userId : null,
    owner_email: params.role === 'OWNER' ? params.email : null,
    floor: draft.floor,
    total_floors: draft.totalFloors,
    year_built: draft.yearBuilt,
    cover_image_url: draft.coverUrl,
    gallery_urls: draft.galleryUrls,
    transaction_type: draft.transaction,
    published_at: new Date().toISOString(),
  }])
  if (error) throw new Error(error.message)
  return { id: propertyId }
}
