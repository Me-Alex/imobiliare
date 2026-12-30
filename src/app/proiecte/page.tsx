import type { Metadata } from 'next'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { ProjectsIndex } from '@/components/projects/project-pages'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { groupListingsByProject } from '@/lib/projects'
import { itemListJsonLd, jsonLdScript } from '@/lib/seo'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Proiecte și ansambluri rezidențiale în București | HQS Imobiliare',
  description:
    'Ansambluri rezidențiale grupate din anunțuri reale care își declară proiectul: anunțuri publicate, dezvoltator declarat și cifre cu mărimea eșantionului. Niciun proiect inventat.',
  alternates: { canonical: '/proiecte' },
  openGraph: {
    title: 'Proiecte și ansambluri rezidențiale | HQS Imobiliare',
    description: 'Grupate doar din anunțuri reale care declară proiectul.',
    url: '/proiecte',
    type: 'website',
  },
}

export default async function ProjectsPage() {
  const catalogue = await getPublishedPropertiesServer(500)
  const groups = groupListingsByProject(catalogue.properties, {
    catalogueIsDemo: catalogue.isDemo,
  })
  const structuredData = groups.length
    ? itemListJsonLd(
        'Proiecte rezidențiale HQS Imobiliare',
        '/proiecte',
        groups.map((group) => ({ name: group.name, path: `/proiecte/${group.slug}` })),
      )
    : null
  return (
    <>
      {structuredData && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdScript(structuredData) }}
        />
      )}
      <PublicHeader />
      <ProjectsIndex groups={groups} />
      <PublicFooter />
    </>
  )
}
