import type { MetadataRoute } from 'next'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { getZonesServer } from '@/lib/zone-server'
import { buildSitemapEntries } from '@/lib/seo'

// Dynamic: real listings/zones only. Demo catalogue is excluded by
// buildSitemapEntries; a configured-but-down data source yields the
// static routes only rather than fabricated URLs.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ properties }, { zones }] = await Promise.all([
    getPublishedPropertiesServer(500),
    getZonesServer(),
  ])
  return buildSitemapEntries(properties, zones)
}
