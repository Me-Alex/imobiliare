import type { MetadataRoute } from 'next'

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://hqs-imobiliare.floreaalexandru2002.workers.dev'

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = ['/', '/proprietati', '/analiza-piata', '/zone', '/servicii', '/evaluare', '/calculator-ipotecar', '/despre-noi', '/contact']
  return routes.map((route, index) => ({
    url: `${SITE_URL}${route}`,
    lastModified: new Date(),
    changeFrequency: index < 2 ? 'daily' : 'weekly',
    priority: index === 0 ? 1 : index === 1 ? 0.9 : 0.7,
  }))
}
