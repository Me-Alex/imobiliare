import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AgentContactButton } from '@/components/agent-contact-button'
import { ContactRevealButton } from '@/components/contact-reveal-button'
import { PublicFooter, PublicHeader } from '@/components/public-chrome'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { getPublicAgentBySlugServer } from '@/lib/public-agents-server'
import { getPublicAgentReviewsServer } from '@/lib/agent-reviews-server'
import { reviewSummaryLabel } from '@/lib/agent-reviews'
import {
  agentListings,
  agentRoleLabel,
  computeAgentStats,
  responseTimeLabel,
} from '@/lib/public-agents'
import { getPublishedPropertiesServer } from '@/lib/property-server'
import { agentPersonJsonLd, jsonLdScript } from '@/lib/seo'
import { formatPrice } from '@/lib/utils'

export const dynamic = 'force-dynamic'

interface AgentRouteProps {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: AgentRouteProps): Promise<Metadata> {
  const { slug } = await params
  const { agent } = await getPublicAgentBySlugServer(slug)
  if (!agent) {
    return {
      title: 'Agent | HQS Imobiliare',
      robots: { index: false, follow: false },
    }
  }
  const description =
    agent.bio ||
    `${agent.name}, ${agentRoleLabel(agent.role).toLowerCase()} în București. Anunțuri publicate și statistici calculate din anunțuri reale.`
  return {
    title: `${agent.name} — ${agentRoleLabel(agent.role)} în București | HQS Imobiliare`,
    description,
    alternates: { canonical: `/agenti/${agent.slug}` },
    openGraph: {
      title: `${agent.name} | HQS Imobiliare`,
      description,
      url: `/agenti/${agent.slug}`,
      type: 'profile',
      ...(agent.avatarUrl ? { images: [{ url: agent.avatarUrl }] } : {}),
    },
  }
}

export default async function AgentDetailPage({ params }: AgentRouteProps) {
  const { slug } = await params
  const [{ agent }, catalogue] = await Promise.all([
    getPublicAgentBySlugServer(slug),
    getPublishedPropertiesServer(500),
  ])
  // Opted-out, inactive, non-staff or pre-migration: no public page.
  if (!agent) notFound()

  const agentReviews = await getPublicAgentReviewsServer(agent.id)
  const listings = agentListings(catalogue.properties, agent.id)
  const stats = computeAgentStats(catalogue.properties, agent.id)
  const response = responseTimeLabel(agent)

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(agentPersonJsonLd(agent)) }}
      />
      <PublicHeader />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <p className="text-sm text-muted-foreground">
          <Link href="/agenti" className="underline-offset-4 hover:underline">
            Agenți
          </Link>{' '}
          / {agent.name}
        </p>
        <div className="mt-6 flex flex-wrap items-start gap-5">
          <Avatar className="h-20 w-20 border">
            {agent.avatarUrl ? <AvatarImage src={agent.avatarUrl} alt="" /> : null}
            <AvatarFallback className="bg-accent font-display text-2xl font-semibold text-primary">
              {agent.name.slice(0, 1)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
              {agent.name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {agentRoleLabel(agent.role)}
              {agent.companyName ? ` · ${agent.companyName}` : ''}
              {agent.licenseNumber ? ` · cod/licență: ${agent.licenseNumber}` : ''}
            </p>
            {agent.bio ? (
              <p className="mt-4 max-w-2xl leading-relaxed">{agent.bio}</p>
            ) : (
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Agentul nu a publicat o descriere.
              </p>
            )}
            <div className="mt-5">
              <div className="flex max-w-sm flex-col gap-2">
                <AgentContactButton agentId={agent.id} agentName={agent.name} />
                <ContactRevealButton agentId={agent.id} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Mesajul ajunge la echipa HQS cu mențiunea agentului solicitat.
                Datele personale de contact ale agentului nu sunt publice în pagină; afișarea directă, dacă agentul a activat-o, cere autentificare și este înregistrată.
              </p>
            </div>
          </div>
        </div>

        <section aria-labelledby="agent-stats" className="mt-12 border-t border-border pt-8">
          <h2 id="agent-stats" className="font-display text-2xl font-medium tracking-tight">
            Activitate publică
          </h2>
          <dl className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Anunțuri publicate
              </dt>
              <dd className="mt-1 text-lg tabular-nums">
                {stats.listingCount} ({stats.saleCount} vânzare · {stats.rentCount} închiriere)
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Preț median de vânzare
              </dt>
              <dd className="mt-1 text-lg tabular-nums">
                {stats.medianSalePrice !== null
                  ? `${formatPrice(stats.medianSalePrice, 'EUR')} (n=${stats.saleSample})`
                  : `Date insuficiente (n=${stats.saleSample})`}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Mediană €/m² vânzare
              </dt>
              <dd className="mt-1 text-lg tabular-nums">
                {stats.medianPricePerSqm !== null
                  ? `${Math.round(stats.medianPricePerSqm).toLocaleString('ro-RO')} €/m² (n=${stats.saleSample})`
                  : `Date insuficiente (n=${stats.saleSample})`}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Chirie mediană
              </dt>
              <dd className="mt-1 text-lg tabular-nums">
                {stats.medianRent !== null
                  ? `${formatPrice(stats.medianRent, 'EUR')}/lună (n=${stats.rentSample})`
                  : `Date insuficiente (n=${stats.rentSample})`}
              </dd>
            </div>
          </dl>
          {stats.zones.length ? (
            <p className="mt-5 text-sm text-muted-foreground">
              Zone cu anunțuri active:{' '}
              {stats.zones.map((zone) => `${zone.label} (${zone.count})`).join(' · ')}
            </p>
          ) : null}
          <p className="mt-2 text-sm text-muted-foreground">
            {response ??
              'Timpul de răspuns nu este afișat: nu există încă suficiente solicitări cu răspuns înregistrat pentru o mediană credibilă.'}
          </p>
        </section>

        <section aria-labelledby="agent-reviews" className="mt-12 border-t border-border pt-8">
          <h2 id="agent-reviews" className="font-display text-2xl font-medium tracking-tight">
            Recenzii verificate
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Numai clienți cu o vizionare finalizată alături de acest agent pot scrie o recenzie,
            iar fiecare recenzie este moderată înainte de publicare.
          </p>
          {agentReviews.unavailable ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Recenziile verificate nu sunt încă activate.
            </p>
          ) : (
            <>
              <p className="mt-4 text-sm font-medium tabular-nums">
                {reviewSummaryLabel(agentReviews.summary)}
              </p>
              {agentReviews.reviews.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Nicio recenzie aprobată de afișat încă.
                </p>
              ) : (
                <ul className="mt-5 space-y-4">
                  {agentReviews.reviews.map((review) => (
                    <li key={review.id} className="border-b border-border/60 pb-4">
                      <p className="text-sm">
                        <span className="font-semibold tabular-nums">{review.rating} din 5</span>
                        {' · '}
                        {review.reviewerDisplayName}
                        {' · '}
                        <time dateTime={review.createdAt}>
                          {new Date(review.createdAt).toLocaleDateString('ro-RO')}
                        </time>
                      </p>
                      {review.body ? (
                        <p className="mt-1 max-w-2xl whitespace-pre-wrap leading-relaxed">
                          {review.body}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {agentReviews.summary.count > agentReviews.reviews.length ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  Sunt afișate cele mai recente {agentReviews.reviews.length} din{' '}
                  {agentReviews.summary.count} recenzii aprobate.
                </p>
              ) : null}
            </>
          )}
        </section>

        <section aria-labelledby="agent-listings" className="mt-12 border-t border-border pt-8">
          <h2 id="agent-listings" className="font-display text-2xl font-medium tracking-tight">
            Anunțuri publicate
          </h2>
          {listings.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Agentul nu are anunțuri publicate în acest moment.
            </p>
          ) : (
            <ul className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
              {listings.map((property) => (
                <li key={property.slug} className="border-b border-border/60 pb-3">
                  <Link href={`/proprietati/${property.slug}`} className="font-medium hover:underline">
                    {property.title}
                  </Link>
                  <p className="mt-1 text-sm tabular-nums text-muted-foreground">
                    {property.zone}, {property.city} · {property.areaSqm} m²
                    {property.rooms ? ` · ${property.rooms} camere` : ''} ·{' '}
                    {formatPrice(property.price, property.currency)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <PublicFooter />
    </>
  )
}
