import { MOCK_PROPERTIES } from '@/lib/mock-data'
import type { D1Database } from '@/lib/db-d1'
import type { Property } from '@/lib/types'
import { getPublishedSupabaseProperties, getPublishedSupabasePropertyBySlug } from '@/lib/supabase-properties'
import { withDemoVirtualTour } from '@/lib/demo-virtual-tours'
import { canServeDemoData } from '@/lib/data-source'

type PropertyRow = Omit<Property, 'featured' | 'createdAt' | 'updatedAt'> & {
  featured: boolean | number
  createdAt: string | Date
  updatedAt: string | Date
}

function normalizeProperty(value: PropertyRow): Property {
  return {
    ...value,
    featured: Boolean(value.featured),
    createdAt: value.createdAt instanceof Date ? value.createdAt.toISOString() : String(value.createdAt),
    updatedAt: value.updatedAt instanceof Date ? value.updatedAt.toISOString() : String(value.updatedAt),
  }
}

export async function getPropertyBySlugServer(slug: string): Promise<Property | null> {
  const supabaseProperty = await getPublishedSupabasePropertyBySlug(slug)
  if (supabaseProperty) return withDemoVirtualTour(supabaseProperty)

  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare')
    const { env } = getCloudflareContext()
    const d1 = (env as unknown as { DB?: D1Database }).DB

    if (d1) {
      const property = await d1
        .prepare('SELECT * FROM Property WHERE slug = ?1 AND status = ?2 LIMIT 1')
        .bind(slug, 'PUBLISHED')
        .first<PropertyRow>()

      return property ? withDemoVirtualTour(normalizeProperty(property)) : null
    }
  } catch (error) {
    // A D1 binding that exists but fails is an outage, not a demo cue:
    // only the absence of a Cloudflare context may fall through, and
    // only demo/unconfigured deployments may serve the demo catalogue.
    if (!canServeDemoData(process.env)) {
      console.error('D1 property query failed:', error)
      return null
    }
  }

  if (!canServeDemoData(process.env)) return null
  const fallback = MOCK_PROPERTIES.find((property) => property.slug === slug)
  return fallback ? withDemoVirtualTour(normalizeProperty(fallback as PropertyRow)) : null
}

export interface ServerCatalogue {
  properties: Property[]
  /** True when the demo catalogue is being served (label it, never index it). */
  isDemo: boolean
}

/**
 * Published listings for server rendering / sitemap. Same honesty policy
 * as the API routes: real Supabase first, then D1, demo only when
 * canServeDemoData allows it; configured-but-down yields an empty list
 * rather than fabricated listings.
 */
export async function getPublishedPropertiesServer(limit = 60): Promise<ServerCatalogue> {
  const supabaseProperties = await getPublishedSupabaseProperties()
  if (supabaseProperties.length > 0) {
    return { properties: supabaseProperties.slice(0, limit), isDemo: false }
  }
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare')
    const { env } = getCloudflareContext()
    const d1 = (env as unknown as { DB?: D1Database }).DB
    if (d1) {
      const result = await d1
        .prepare('SELECT * FROM Property WHERE status = ?1 ORDER BY createdAt DESC LIMIT ?2')
        .bind('PUBLISHED', limit)
        .all<{ results: PropertyRow[] }>()
      return { properties: (result.results ?? []).map(normalizeProperty), isDemo: false }
    }
  } catch (error) {
    if (!canServeDemoData(process.env)) {
      console.error('D1 property list query failed:', error)
      return { properties: [], isDemo: false }
    }
  }
  if (!canServeDemoData(process.env)) return { properties: [], isDemo: false }
  return {
    properties: MOCK_PROPERTIES.slice(0, limit).map((p) => normalizeProperty(p as PropertyRow)),
    isDemo: true,
  }
}
