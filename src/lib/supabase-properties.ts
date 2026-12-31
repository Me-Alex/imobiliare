import {
  isPriceHistoryMissingError,
  lastChangeSummariesByProperty,
  normalizePriceHistory,
  PRICE_HISTORY_CATALOG_LIMIT,
  PRICE_HISTORY_DETAIL_LIMIT,
  summarizePriceHistory,
} from '@/lib/price-history'
import { isBlurSchemaMissingError, sanitizeBlurUrls } from '@/lib/gallery-blur'
import { isPublishedAtMissingError } from '@/lib/listing-history'
import { isFreshnessSchemaMissingError } from '@/lib/listing-freshness'
import {
  PRICE_INDEX_HISTORY_LIMIT,
  priceIndexHistoryRowFromRow,
  type PriceIndexHistoryRow,
} from '@/lib/price-index'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  isTrustSchemaMissingError,
  TRUST_SELECT_COLUMNS,
  trustFieldsFromSupabaseRow,
} from '@/lib/trust-fields'
import type { Property } from '@/lib/types'
import type { VirtualTour, VirtualTourHotspot, VirtualTourScene } from '@/lib/virtual-tours'

interface RawHotspot {
  id: string
  label: string
  yaw: number
  pitch: number
  target_scene_id: string
}

interface RawScene {
  id: string
  title: string
  image_url: string | null
  storage_bucket: 'virtual-tour-drafts' | 'virtual-tours'
  storage_path: string
  sort_order: number
  initial_yaw: number
  initial_pitch: number
  initial_fov: number
  virtual_tour_hotspots?: RawHotspot[] | null
}

interface RawTour {
  id: string
  provider: VirtualTour['provider']
  status: VirtualTour['status']
  title: string
  external_url: string | null
  entry_scene_id: string | null
  virtual_tour_scenes?: RawScene[] | null
}

interface RawProperty {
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
  year_built: number | null
  address: string | null
  zone: string | null
  sector: string | null
  city: string
  lat: number | null
  lng: number | null
  status: string
  featured: boolean | null
  cover_image_url: string | null
  gallery_urls: string[] | null
  gallery_blur_urls?: unknown
  agent_id?: string | null
  created_at: string | null
  published_at?: string | null
  last_confirmed_at?: string | null
  updated_at: string | null
  virtual_tours?: RawTour[] | RawTour | null
}

const PROPERTY_BASE_SELECT = `
  id,title,slug,description,type,transaction_type,price,currency,area_sqm,rooms,bathrooms,
  floor,year_built,address,zone,sector,city,lat,lng,status,featured,cover_image_url,gallery_urls,
  agent_id,created_at,updated_at,
  virtual_tours(
    id,provider,status,title,external_url,entry_scene_id,
    virtual_tour_scenes!virtual_tour_scenes_tour_id_fkey(
      id,title,image_url,storage_bucket,storage_path,sort_order,initial_yaw,initial_pitch,initial_fov,
      virtual_tour_hotspots!virtual_tour_hotspots_scene_id_fkey(id,label,yaw,pitch,target_scene_id)
    )
  )
`

/**
 * Trust columns (and `published_at`, Phase 61) ride along when present. Until
 * then the select fails with a missing-column error and callers retry
 * with PROPERTY_BASE_SELECT, so the catalog keeps working and trust
 * fields stay honestly absent.
 */
const PROPERTY_SELECT = PROPERTY_BASE_SELECT.replace(
  'created_at,updated_at,',
  `created_at,published_at,last_confirmed_at,updated_at,gallery_blur_urls,${TRUST_SELECT_COLUMNS.join(',')},`,
)

/** Extended select (trust + blur) missing pre-migration → base retry. */
function isExtendedSelectMissingError(error: unknown): boolean {
  return (
    isTrustSchemaMissingError(error) ||
    isBlurSchemaMissingError(error) ||
    isPublishedAtMissingError(error) ||
    isFreshnessSchemaMissingError(error as { code?: string; message?: string })
  )
}

function firstTour(value: RawProperty['virtual_tours']): RawTour | null {
  if (Array.isArray(value)) return value.find((tour) => tour.status === 'PUBLISHED') || null
  return value?.status === 'PUBLISHED' ? value : null
}

function normalizeHotspot(row: RawHotspot): VirtualTourHotspot {
  return {
    id: row.id,
    label: row.label,
    yaw: Number(row.yaw),
    pitch: Number(row.pitch),
    targetSceneId: row.target_scene_id,
  }
}

function normalizeScene(row: RawScene): VirtualTourScene | null {
  if (!row.image_url) return null
  return {
    id: row.id,
    title: row.title,
    imageUrl: row.image_url,
    storageBucket: row.storage_bucket,
    storagePath: row.storage_path,
    sortOrder: Number(row.sort_order),
    initialYaw: Number(row.initial_yaw),
    initialPitch: Number(row.initial_pitch),
    initialFov: Number(row.initial_fov),
    hotspots: (row.virtual_tour_hotspots || []).map(normalizeHotspot),
  }
}

function normalizeTour(row: RawTour | null): VirtualTour | null {
  if (!row) return null
  const scenes = (row.virtual_tour_scenes || [])
    .map(normalizeScene)
    .filter((scene): scene is VirtualTourScene => scene !== null)
    .sort((a, b) => a.sortOrder - b.sortOrder)

  if (row.provider === 'NATIVE' && scenes.length === 0) return null
  if (row.provider !== 'NATIVE' && !row.external_url) return null
  return {
    id: row.id,
    provider: row.provider,
    status: row.status,
    title: row.title,
    externalUrl: row.external_url,
    entrySceneId: row.entry_scene_id,
    scenes,
  }
}

function normalizeProperty(row: RawProperty): Property {
  const price = Number(row.price) || 0
  const areaSqm = Number(row.area_sqm) || 0
  const now = new Date().toISOString()
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description || '',
    type: row.type,
    transaction: row.transaction_type || 'SALE',
    price,
    currency: row.currency || 'EUR',
    areaSqm,
    rooms: row.rooms || 0,
    bathrooms: row.bathrooms || 0,
    floor: row.floor,
    yearBuilt: row.year_built,
    address: row.address || row.zone || row.city,
    zone: row.zone || row.city,
    sector: row.sector,
    city: row.city,
    lat: row.lat,
    lng: row.lng,
    status: row.status,
    featured: Boolean(row.featured),
    coverUrl: row.cover_image_url,
    galleryUrls: JSON.stringify(row.gallery_urls || []),
    galleryBlurUrls: sanitizeBlurUrls(
      row.gallery_blur_urls,
      (row.gallery_urls || []).length,
    ),
    pricePerSqm: areaSqm > 0 ? Math.round(price / areaSqm) : null,
    agentId: row.agent_id ?? null,
    virtualTour: normalizeTour(firstTour(row.virtual_tours)),
    ...trustFieldsFromSupabaseRow(row as unknown as Record<string, unknown>),
    createdAt: row.created_at || now,
    publishedAt: row.published_at ?? null,
    lastConfirmedAt: row.last_confirmed_at ?? null,
    updatedAt: row.updated_at || row.created_at || now,
  }
}

const PRICE_HISTORY_SELECT =
  'id,property_id,old_price,new_price,currency,old_currency,changed_at,source'

/**
 * Attach the last recorded price change to catalog listings (Phase 5
 * slice 2), so favorites/compare can show it without a per-listing query.
 * One bounded newest-first read across the page; a listing whose last
 * change fell outside the bound gets no summary, never a wrong one.
 * Pre-migration the table is absent and listings pass through unchanged.
 */
async function attachPriceChangeSummaries(properties: Property[]): Promise<Property[]> {
  if (properties.length === 0) return properties
  const { data, error } = await supabase
    .from('property_price_history')
    .select(PRICE_HISTORY_SELECT)
    .in('property_id', properties.map((property) => property.id))
    .neq('source', 'initial')
    .order('changed_at', { ascending: false })
    .limit(PRICE_HISTORY_CATALOG_LIMIT)
  if (error) {
    if (!isPriceHistoryMissingError(error)) {
      console.warn('Price history unavailable:', error.message)
    }
    return properties
  }
  const summaries = lastChangeSummariesByProperty(data)
  if (summaries.size === 0) return properties
  return properties.map((property) => {
    const summary = summaries.get(property.id)
    return summary ? { ...property, ...summary } : property
  })
}

export async function getPublishedSupabaseProperties(): Promise<Property[]> {
  if (!isSupabaseConfigured) return []
  const query = (select: string) => supabase
    .from('properties')
    .select(select)
    .eq('status', 'PUBLISHED')
    .order('created_at', { ascending: false })
    .limit(200)
  let { data, error } = await query(PROPERTY_SELECT)
  if (error && isExtendedSelectMissingError(error)) {
    ;({ data, error } = await query(PROPERTY_BASE_SELECT))
  }
  if (error) {
    console.warn('Supabase properties unavailable:', error.message)
    return []
  }
  const properties = ((data || []) as unknown as RawProperty[]).map(normalizeProperty)
  return attachPriceChangeSummaries(properties)
}

export async function getPublishedSupabasePropertyBySlug(slug: string): Promise<Property | null> {
  if (!isSupabaseConfigured) return null
  const query = (select: string) => supabase
    .from('properties')
    .select(select)
    .eq('slug', slug)
    .eq('status', 'PUBLISHED')
    .maybeSingle()
  let { data, error } = await query(PROPERTY_SELECT)
  if (error && isExtendedSelectMissingError(error)) {
    ;({ data, error } = await query(PROPERTY_BASE_SELECT))
  }
  if (error) {
    console.warn('Supabase property unavailable:', error.message)
    return null
  }
  if (!data) return null
  const property = normalizeProperty(data as unknown as RawProperty)

  // Recorded price history for the detail page, bounded and newest first.
  // Pre-migration the table is absent: priceHistory stays unset and the
  // detail keeps its honest "Indisponibil" state.
  const history = await supabase
    .from('property_price_history')
    .select(PRICE_HISTORY_SELECT)
    .eq('property_id', property.id)
    .order('changed_at', { ascending: false })
    .limit(PRICE_HISTORY_DETAIL_LIMIT)
  if (history.error) {
    if (!isPriceHistoryMissingError(history.error)) {
      console.warn('Price history unavailable:', history.error.message)
    }
    return property
  }
  const entries = normalizePriceHistory(history.data)
  const { lastChange } = summarizePriceHistory(entries)
  return {
    ...property,
    priceHistory: entries,
    ...(lastChange
      ? {
          priceLastChangeAt: lastChange.priceLastChangeAt,
          previousPrice: lastChange.previousPrice,
          previousCurrency: lastChange.previousCurrency,
          priceChangePercent: lastChange.priceChangePercent,
        }
      : {}),
  }
}

export interface RecordedPriceHistoryRead {
  rows: PriceIndexHistoryRow[]
  /** True when more recordings exist beyond the bounded read. */
  truncated: boolean
  /** True when the history table is absent (pre-migration) or unreadable. */
  unavailable: boolean
}

/**
 * Recorded price changes for the zone price index (Phase 32): one bounded
 * newest-first read across the given published listings. The +1 probe row
 * detects truncation so the page can state that older recordings exist
 * beyond the bound instead of silently presenting a partial series as
 * complete. Pre-migration the table is absent and the index shows its
 * honest no-recordings state.
 */
export async function getRecordedPriceHistoryRows(
  propertyIds: string[],
): Promise<RecordedPriceHistoryRead> {
  if (!isSupabaseConfigured || propertyIds.length === 0) {
    return { rows: [], truncated: false, unavailable: !isSupabaseConfigured }
  }
  const { data, error } = await supabase
    .from('property_price_history')
    .select(PRICE_HISTORY_SELECT)
    .in('property_id', propertyIds)
    .order('changed_at', { ascending: false })
    .limit(PRICE_INDEX_HISTORY_LIMIT + 1)
  if (error) {
    if (!isPriceHistoryMissingError(error)) {
      console.warn('Price history unavailable:', error.message)
    }
    return { rows: [], truncated: false, unavailable: true }
  }
  const raw = data || []
  const truncated = raw.length > PRICE_INDEX_HISTORY_LIMIT
  const rows = raw
    .slice(0, PRICE_INDEX_HISTORY_LIMIT)
    .map(priceIndexHistoryRowFromRow)
    .filter((row): row is PriceIndexHistoryRow => row !== null)
  return { rows, truncated, unavailable: false }
}
