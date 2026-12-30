import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { GuideArticle } from '@/components/guides/guide-pages'
import { GUIDES, findGuideBySlug, guidePath } from '@/lib/guides'
import { languageAlternates } from '@/lib/i18n'

export const dynamicParams = false

export function generateStaticParams() {
  return GUIDES.map((entry) => ({ slug: entry.roSlug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const entry = findGuideBySlug(slug, 'ro')
  if (!entry) return {}
  const content = entry.content.ro
  return {
    title: `${content.title} | HQS Imobiliare`,
    description: content.description,
    alternates: {
      canonical: guidePath(entry, 'ro'),
      ...languageAlternates(guidePath(entry, 'ro'), guidePath(entry, 'en')),
    },
    openGraph: {
      title: content.title,
      description: content.description,
      url: guidePath(entry, 'ro'),
      type: 'article',
      locale: 'ro_RO',
      publishedTime: entry.publishedAt,
    },
  }
}

export default async function GuideRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const entry = findGuideBySlug(slug, 'ro')
  if (!entry) notFound()
  return <GuideArticle locale="ro" guideEntry={entry} />
}
