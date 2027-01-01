import { NextRequest, NextResponse } from 'next/server'
import { getSafeDb } from '@/lib/edge-db'
import { MOCK_PROPERTIES } from '@/lib/mock-data'
import { getPublishedSupabaseProperties } from '@/lib/supabase-properties'
import { withDemoVirtualTours } from '@/lib/demo-virtual-tours'
import type { Property } from '@/lib/types'
import { canServeDemoData, dataUnavailableBody } from '@/lib/data-source'
import { normalizeCatalogSort, sortCatalogProperties } from '@/lib/search-ranking'
import { matchListingSearch, sortBySearchRelevance } from '@/lib/search-relevance'

const PROPERTY_TYPE_ALIASES: Record<string, string> = {
  APARTAMENT: 'APARTMENT',
  APARTMENT: 'APARTMENT',
  CASA: 'HOUSE',
  HOUSE: 'HOUSE',
  VILA: 'VILLA',
  VILLA: 'VILLA',
  TEREN: 'LAND',
  LAND: 'LAND',
  COMERCIAL: 'COMMERCIAL',
  'SPATIU COMERCIAL': 'COMMERCIAL',
  COMMERCIAL: 'COMMERCIAL',
}

const TRANSACTION_ALIASES: Record<string, string> = {
  VANZARE: 'SALE',
  SALE: 'SALE',
  INCHIRIERE: 'RENT',
  RENT: 'RENT',
}

function comparableValue(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
}

function normalizeProperty(property: Property): Property {
  const type = comparableValue(property.type)
  const transaction = comparableValue(property.transaction)
  return {
    ...property,
    type: PROPERTY_TYPE_ALIASES[type] ?? type,
    transaction: TRANSACTION_ALIASES[transaction] ?? transaction,
  }
}

function sameValue(value: string, expected: string): boolean {
  return comparableValue(value) === comparableValue(expected)
}

function positiveInteger(value: string | null, fallback: number, maximum = Number.MAX_SAFE_INTEGER): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback
  return Math.min(maximum, Math.max(1, Math.floor(parsed)))
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')
  const zone = searchParams.get('zone')
  const transaction = searchParams.get('transaction')
  const minPrice = searchParams.get('minPrice')
  const maxPrice = searchParams.get('maxPrice')
  const rooms = searchParams.get('rooms') || searchParams.get('minRooms')
  const minArea = searchParams.get('minArea')
  const maxArea = searchParams.get('maxArea')
  const sort = searchParams.get('sort') || 'newest'
  const featured = searchParams.get('featured')
  const query = searchParams.get('q') || searchParams.get('search')
  const virtualTour = searchParams.get('virtualTour')
  const page = positiveInteger(searchParams.get('page'), 1)
  const pageSize = positiveInteger(searchParams.get('pageSize'), 12, 50)

  const demoAllowed = canServeDemoData(process.env)
  let baseProperties: Property[] = demoAllowed ? MOCK_PROPERTIES as Property[] : []
  let demo = demoAllowed
  let degraded = false
  const db = await getSafeDb()
  if (db) {
    try {
      baseProperties = await db.property.findMany({
        where: { status: 'PUBLISHED' },
        orderBy: { createdAt: 'desc' },
      }) as unknown as Property[]
      demo = false
    } catch (error) {
      console.error('DB property query failed:', error)
      if (!demoAllowed) degraded = true
    }
  }

  const supabaseProperties = await getPublishedSupabaseProperties()
  // Configured deployment, database down, and no real Supabase listings
  // either: say so honestly instead of serving the demo catalogue.
  if (degraded && supabaseProperties.length === 0) {
    return NextResponse.json(dataUnavailableBody(), { status: 503 })
  }
  if (supabaseProperties.length > 0 && !db) demo = false
  const merged = new Map<string, Property>()
  baseProperties.forEach((property) => merged.set(property.slug, normalizeProperty(property)))
  supabaseProperties.forEach((property) => merged.set(property.slug, normalizeProperty(property)))
  let filtered = withDemoVirtualTours(Array.from(merged.values()))
    .filter((property) => property.status === 'PUBLISHED')

  if (type) filtered = filtered.filter((property) => sameValue(property.type, PROPERTY_TYPE_ALIASES[comparableValue(type)] ?? type))
  if (zone) filtered = filtered.filter((property) => sameValue(property.zone, zone))
  if (transaction) filtered = filtered.filter((property) => sameValue(property.transaction, TRANSACTION_ALIASES[comparableValue(transaction)] ?? transaction))
  if (featured === 'true') filtered = filtered.filter((property) => property.featured)
  if (minPrice) filtered = filtered.filter((property) => property.price >= Number(minPrice))
  if (maxPrice) filtered = filtered.filter((property) => property.price <= Number(maxPrice))
  if (rooms) filtered = filtered.filter((property) => property.rooms >= Number(rooms))
  if (minArea) filtered = filtered.filter((property) => property.areaSqm >= Number(minArea))
  if (maxArea) filtered = filtered.filter((property) => property.areaSqm <= Number(maxArea))
  if (virtualTour === 'with') filtered = filtered.filter((property) => Boolean(property.virtualTour))
  if (virtualTour === 'without') filtered = filtered.filter((property) => !property.virtualTour)
  if (query) {
    // Phase 119: tokenized AND matching, diacritic-insensitive, with
    // the disclosed Romanian synonym map (garsonieră↔apartament,
    // chirie↔închiriere…) over title/description/address/zone plus
    // type/transaction labels. See src/lib/search-relevance.ts.
    filtered = filtered.filter((property) => matchListingSearch(property, query).matched)
  }

  // Plain field sort with a disclosed deterministic tie-break (newer
  // first, then id). Relevance orders ONLY on explicit sort=relevance
  // with a query; no featured/paid boost — see search-ranking.ts.
  filtered = normalizeCatalogSort(sort) === 'relevance' && query
    ? sortBySearchRelevance(filtered, query)
    : sortCatalogProperties(filtered, sort)

  const total = filtered.length
  const start = (page - 1) * pageSize
  const properties = filtered.slice(start, start + pageSize)
  return NextResponse.json({
    properties,
    total,
    page,
    pageSize,
    hasMore: start + pageSize < total,
    ...(demo ? { demo: true } : {}),
    ...(degraded ? { degraded: true } : {}),
  })
}
