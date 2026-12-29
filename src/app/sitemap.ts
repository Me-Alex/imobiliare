import type { MetadataRoute } from 'next'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { getZonesServer } from '@/lib/zone-server'
import { getPublicAgentsServer } from '@/lib/public-agents-server'
import { buildSitemapEntries } from '@/lib/seo'
import { qualifyingZoneTypeCombos, zoneTypeSitemapPaths } from '@/lib/programmatic-seo'

// Dynamic: real listings/zones only. Demo catalogue is excluded by
// buildSitemapEntries; a configured-but-down data source yields the
// static routes only rather than fabricated URLs. Agent URLs are only
// the opted-in public profiles returned by the RPC.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [catalogue, { zones }, { agents }] = await Promise.all([
    getPublishedPropertiesServer(500),
    getZonesServer(),
    getPublicAgentsServer(),
  ])
  // Phase 18: zone+type URLs only for qualifying combos (n>=3 real
  // published non-demo listings); a demo catalogue yields none.
  const zoneTypePaths = qualifyingZoneTypeCombos(catalogue.properties, zones, {
    catalogueIsDemo: catalogue.isDemo,
  }).map(zoneTypeSitemapPaths)
  return buildSitemapEntries(catalogue.properties, zones, undefined, agents, zoneTypePaths)
}
