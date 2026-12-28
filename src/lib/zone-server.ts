import { getSafeDb } from '@/lib/edge-db'
import { MOCK_ZONES_WITH_COUNTS } from '@/lib/mock-data'
import { canServeDemoData } from '@/lib/data-source'
import type { Zone } from '@/lib/types'

export interface ServerZones {
  zones: Zone[]
  isDemo: boolean
}

/** Zones for server rendering / sitemap, mirroring /api/zones policy. */
export async function getZonesServer(): Promise<ServerZones> {
  const db = await getSafeDb()
  if (db) {
    try {
      const zones = await db.zone.findMany({ orderBy: { sortOrder: 'asc' } })
      const counts = await db.property.groupBy({
        by: ['zone'],
        where: { status: 'PUBLISHED' },
        _count: true,
      })
      const countMap = new Map(counts.map((p: { zone: string; _count: number }) => [p.zone, p._count]))
      return {
        zones: zones.map((z: Zone) => ({ ...z, _count: { properties: countMap.get(z.name) ?? 0 } })),
        isDemo: false,
      }
    } catch (error) {
      if (!canServeDemoData(process.env)) {
        console.error('Zone query failed:', error)
        return { zones: [], isDemo: false }
      }
    }
  }
  if (!canServeDemoData(process.env)) return { zones: [], isDemo: false }
  return { zones: MOCK_ZONES_WITH_COUNTS as Zone[], isDemo: true }
}

export async function getZoneBySlugServer(slug: string): Promise<{ zone: Zone | null; isDemo: boolean }> {
  const { zones, isDemo } = await getZonesServer()
  return { zone: zones.find((z) => z.slug === slug) ?? null, isDemo }
}
