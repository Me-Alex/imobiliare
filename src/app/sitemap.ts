import type { MetadataRoute } from 'next'
import { getSafeDb } from '@/lib/edge-db'
import { MOCK_PROPERTIES } from '@/lib/mock-data'

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://hqsimobiliare.ro').replace(/\/+$/, '')

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes = [
    '/',
    '/proprietati',
    '/analiza-piata',
    '/zone',
    '/servicii',
    '/evaluare',
    '/despre-noi',
    '/termeni',
    '/confidentialitate',
  ]

  const entries: MetadataRoute.Sitemap = staticRoutes.map((route, index) => ({
    url: `${SITE_URL}${route === '/' ? '' : route}`,
    lastModified: new Date(),
    changeFrequency: index < 3 ? 'daily' : 'weekly',
    priority: index === 0 ? 1 : index === 1 ? 0.9 : 0.7,
  }))

  let propertySlugs: Array<{ slug: string; updatedAt?: string | Date }> = []
  try {
    const db = await getSafeDb()
    if (db) {
      const rows = await db.property.findMany({
        where: { status: 'PUBLISHED' },
        select: { slug: true, updatedAt: true },
        take: 200,
      })
      propertySlugs = rows.map((r) => ({
        slug: String(r.slug),
        updatedAt: r.updatedAt as string | Date | undefined,
      }))
    }
  } catch {
    // Fall back to embedded property slugs
  }

  if (propertySlugs.length === 0) {
    propertySlugs = MOCK_PROPERTIES.map((p) => ({ slug: p.slug, updatedAt: p.updatedAt }))
  }

  const seen = new Set<string>()
  for (const item of propertySlugs) {
    if (!item.slug || seen.has(item.slug)) continue
    seen.add(item.slug)
    const parsedDate = item.updatedAt ? new Date(item.updatedAt) : new Date()
    entries.push({
      url: `${SITE_URL}/proprietati/${encodeURIComponent(item.slug)}`,
      lastModified: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
      changeFrequency: 'weekly',
      priority: 0.8,
    })
  }

  return entries
}
