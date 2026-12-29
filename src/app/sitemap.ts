import type { MetadataRoute } from 'next'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { getZonesServer } from '@/lib/zone-server'
import { getPublicAgentsServer } from '@/lib/public-agents-server'
import { buildSitemapEntries } from '@/lib/seo'

// Dynamic: real listings/zones only. Demo catalogue is excluded by
// buildSitemapEntries; a configured-but-down data source yields the
// static routes only rather than fabricated URLs. Agent URLs are only
// the opted-in public profiles returned by the RPC.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ properties }, { zones }, { agents }] = await Promise.all([
    getPublishedPropertiesServer(500),
    getZonesServer(),
    getPublicAgentsServer(),
  ])
  return buildSitemapEntries(properties, zones, undefined, agents)
}
