import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { ProjectDetail } from '@/components/projects/project-pages'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { findProjectGroup } from '@/lib/projects'
import { itemListJsonLd, jsonLdScript } from '@/lib/seo'

export const dynamic = 'force-dynamic'

interface ProjectRouteProps {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: ProjectRouteProps): Promise<Metadata> {
  const { slug } = await params
  const catalogue = await getPublishedPropertiesServer(500)
  const group = findProjectGroup(catalogue.properties, slug, {
    catalogueIsDemo: catalogue.isDemo,
  })
  if (!group) {
    return {
      title: 'Proiect | HQS Imobiliare',
      robots: { index: false, follow: false },
    }
  }
  const description = `${group.listingCount} anunțuri publicate declară proiectul ${group.name}${group.city ? ` în ${group.city}` : ''}. Cifre calculate din anunțurile reale, cu mărimea eșantionului afișată.`
  return {
    title: `${group.name} — proiect rezidențial | HQS Imobiliare`,
    description,
    alternates: { canonical: `/proiecte/${group.slug}` },
    // Thin groups stay reachable for visitors but out of the index,
    // mirroring the sitemap floor (n>=3 real listings).
    ...(group.listingCount < 3 ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title: `${group.name} | HQS Imobiliare`,
      description,
      url: `/proiecte/${group.slug}`,
      type: 'website',
    },
  }
}

export default async function ProjectDetailPage({ params }: ProjectRouteProps) {
  const { slug } = await params
  const catalogue = await getPublishedPropertiesServer(500)
  const group = findProjectGroup(catalogue.properties, slug, {
    catalogueIsDemo: catalogue.isDemo,
  })
  // No real published listing declares this project: no page. We never
  // render a project shell for a name nobody declared.
  if (!group) notFound()
  const structuredData = itemListJsonLd(
    `Anunțuri în ${group.name}`,
    `/proiecte/${group.slug}`,
    group.listings.map((listing) => ({
      name: listing.title,
      path: `/proprietati/${listing.slug}`,
    })),
  )
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(structuredData) }}
      />
      <PublicHeader />
      <ProjectDetail group={group} />
      <PublicFooter />
    </>
  )
}
