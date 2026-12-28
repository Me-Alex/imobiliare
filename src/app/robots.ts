import type { MetadataRoute } from 'next'
import { siteUrl } from '@/lib/seo'

export default function robots(): MetadataRoute.Robots {
  return {
    // /termeni and /confidentialitate are deliberately NOT disallowed:
    // they carry a noindex meta tag, which crawlers can only honour if
    // they are allowed to fetch the pages.
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/admin', '/cont', '/login', '/dev/', '/compara'] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  }
}
