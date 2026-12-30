import type { Metadata } from 'next'
import Link from 'next/link'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { getPublicAgentsServer } from '@/lib/public-agents-server'
import { agentRoleLabel, computeAgentStats, responseTimeLabel } from '@/lib/public-agents'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { itemListJsonLd, jsonLdScript } from '@/lib/seo'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Agenți imobiliari în București | HQS Imobiliare',
  description:
    'Profile publice ale agenților HQS care au ales să le publice: anunțuri active, zone acoperite și statistici calculate din anunțuri reale.',
  alternates: { canonical: '/agenti' },
  openGraph: {
    title: 'Agenți imobiliari în București | HQS Imobiliare',
    description: 'Profile publice opt-in, cu statistici calculate din anunțuri reale.',
    url: '/agenti',
    type: 'website',
  },
}

export default async function AgentsPage() {
  const [{ agents, unavailable }, catalogue] = await Promise.all([
    getPublicAgentsServer(),
    getPublishedPropertiesServer(500),
  ])
  const structuredData = agents.length
    ? itemListJsonLd(
        'Agenți HQS Imobiliare',
        '/agenti',
        agents.map((agent) => ({ name: agent.name, path: `/agenti/${agent.slug}` })),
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
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
          Agenți în București
        </h1>
        <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">
          Fiecare profil de mai jos este publicat doar cu acordul agentului.
          Statisticile sunt calculate din anunțurile sale publicate, cu mărimea
          eșantionului afișată; datele de contact personale nu sunt publice.
        </p>
        <p className="mt-3 max-w-2xl leading-relaxed text-muted-foreground">
          Aceiași agenți pot fi comparați în{' '}
          <Link href="/agenti/clasament" className="text-foreground hover:underline">
            clasamentul pe indicatori separați
          </Link>
          , unde fiecare clasare cere un eșantion minim și nimeni nu este
          clasat sub prag.
        </p>
        {agents.length === 0 ? (
          <p className="mt-10 rounded-lg border border-dashed border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
            {unavailable
              ? 'Profilele publice ale agenților nu sunt încă activate pe această instalare. Niciun profil nu este afișat până la activare și acordul fiecărui agent.'
              : 'Niciun agent nu și-a publicat încă profilul. Profilele apar aici doar după acordul explicit al fiecărui agent.'}
          </p>
        ) : (
          <ul aria-label="Agenți cu profil public" className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {agents.map((agent) => {
              const stats = computeAgentStats(catalogue.properties, agent.id)
              const response = responseTimeLabel(agent)
              return (
                <li key={agent.slug} className="border-t border-border pt-5">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-12 w-12 border">
                      {agent.avatarUrl ? <AvatarImage src={agent.avatarUrl} alt="" /> : null}
                      <AvatarFallback className="bg-accent font-semibold text-primary">
                        {agent.name.slice(0, 1)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <Link
                        href={`/agenti/${agent.slug}`}
                        className="font-display text-lg font-medium tracking-tight hover:underline"
                      >
                        {agent.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {agentRoleLabel(agent.role)}
                        {agent.companyName ? ` · ${agent.companyName}` : ''}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 text-sm tabular-nums text-muted-foreground">
                    {stats.listingCount}{' '}
                    {stats.listingCount === 1 ? 'anunț publicat' : 'anunțuri publicate'}
                    {stats.zones.length
                      ? ` · zone: ${stats.zones.slice(0, 3).map((z) => z.label).join(', ')}`
                      : ''}
                  </p>
                  {response ? (
                    <p className="mt-1 text-sm text-muted-foreground">{response}</p>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </main>
      <PublicFooter />
    </>
  )
}
