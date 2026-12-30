'use client'

import { HandCoins } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  formatOfferRatio,
  OFFER_ACCEPTANCE_FLOOR,
  OFFER_MEDIAN_FLOOR,
  OFFER_OUTCOME_LABELS,
  type OfferAnalytics,
  type OfferOutcomeKey,
} from '@/lib/offer-analytics'

const OUTCOME_ORDER: readonly OfferOutcomeKey[] = [
  'SUBMITTED', 'COUNTERED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED', 'OTHER',
]

function AnalyticsBody({ analytics }: { analytics: OfferAnalytics }) {
  const outcomeRows = OUTCOME_ORDER.filter((key) => analytics.outcomes[key] > 0)
  return (
    <>
      <div className="flex items-end gap-2">
        <span className="text-3xl font-bold tabular-nums">
          {analytics.medianRatio !== null ? formatOfferRatio(analytics.medianRatio) : '—'}
        </span>
        <span className="pb-1 text-sm text-muted-foreground">
          {analytics.medianRatio !== null
            ? `ofertă inițială mediană din prețul cerut · n=${analytics.ratioSample} negocieri`
            : `date insuficiente pentru mediană · n=${analytics.ratioSample} negocieri (necesar n≥${OFFER_MEDIAN_FLOOR})`}
        </span>
      </div>
      {analytics.ratioQ1 !== null && analytics.ratioQ3 !== null ? (
        <p className="mt-1 text-sm tabular-nums text-muted-foreground">
          Interval intercuartilic al ofertelor inițiale: {formatOfferRatio(analytics.ratioQ1)}–{formatOfferRatio(analytics.ratioQ3)} din prețul cerut.
        </p>
      ) : null}

      <h3 className="mt-4 text-sm font-medium">Distribuția ofertelor inițiale</h3>
      <dl className="mt-2 space-y-1 text-sm tabular-nums">
        {analytics.buckets.map((bucket) => (
          <div key={bucket.key} className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{bucket.label}</dt>
            <dd className="font-medium">
              {bucket.count}
              {bucket.share !== null ? ` din n=${analytics.ratioSample} (${Math.round(bucket.share * 100)}%)` : ''}
            </dd>
          </div>
        ))}
      </dl>

      <h3 className="mt-4 text-sm font-medium">Rezultate înregistrate</h3>
      <dl className="mt-2 space-y-1 text-sm tabular-nums">
        {outcomeRows.map((key) => (
          <div key={key} className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{OFFER_OUTCOME_LABELS[key]}</dt>
            <dd className="font-medium">{analytics.outcomes[key]} din n={analytics.buyerOffers} oferte</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 border-t pt-3 text-sm leading-6">
        {analytics.acceptanceShare !== null ? (
          <p>
            <span className="font-medium tabular-nums">
              {analytics.acceptedDeals} din n={analytics.closedDeals} negocieri încheiate ({Math.round(analytics.acceptanceShare * 100)}%)
            </span>{' '}
            s-au terminat cu o ofertă acceptată în dosar.
            {analytics.openDeals ? ` Alte n=${analytics.openDeals} negocieri sunt încă deschise și nu intră în calcul.` : ''}
          </p>
        ) : (
          <p className="text-muted-foreground">
            Ponderea negocierilor încheiate cu ofertă acceptată nu este afișată încă: n={analytics.closedDeals} negocieri
            încheiate ({analytics.acceptedDeals} cu ofertă acceptată), necesar n≥{OFFER_ACCEPTANCE_FLOOR}. Nu calculăm o
            „rată de acceptare” pe oferte individuale, pentru că ofertele închise automat la acceptarea altei oferte din
            același dosar ar denatura-o.
          </p>
        )}
        <dl className="mt-2 space-y-1 tabular-nums">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">Contraoferte (partea vânzătorului)</dt>
            <dd className="font-medium">
              n={analytics.counterOffers}
              {analytics.medianCounterRatio !== null
                ? ` · mediană ${formatOfferRatio(analytics.medianCounterRatio)} din prețul cerut`
                : ''}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">Preț acceptat vs cerut</dt>
            <dd className="font-medium">
              {analytics.medianAcceptedRatio !== null
                ? `mediană ${formatOfferRatio(analytics.medianAcceptedRatio)} · n=${analytics.acceptedSample}`
                : `date insuficiente · n=${analytics.acceptedSample} acceptate (necesar n≥${OFFER_MEDIAN_FLOOR})`}
            </dd>
          </div>
          {analytics.revisions > 0 ? (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted-foreground">Revizuiri după oferta inițială</dt>
              <dd className="font-medium">n={analytics.revisions}</dd>
            </div>
          ) : null}
        </dl>
      </div>
    </>
  )
}

/**
 * Phase 54: offer-vs-asking analytics for the selected listing plus a
 * portfolio line, from rows the caller's own RLS already returns.
 * Aggregate only — no party identity ever reaches this component.
 */
export function OfferAnalyticsCard({
  selected,
  portfolio,
  selectedIsDemo,
  unavailable,
  truncated,
}: {
  selected: OfferAnalytics
  portfolio: OfferAnalytics
  selectedIsDemo: boolean
  unavailable: boolean
  truncated: boolean
}) {
  return (
    <Card id="owner-offer-analytics" className="scroll-mt-36">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <HandCoins className="h-4 w-4 text-primary" /> Oferte vs prețul cerut
        </CardTitle>
      </CardHeader>
      <CardContent>
        {selectedIsDemo ? (
          <p className="text-sm leading-6 text-muted-foreground">
            Anunț suspect demo: ofertele lui sunt excluse din agregate și nu sunt afișate aici.
          </p>
        ) : unavailable ? (
          <p className="text-sm leading-6 text-muted-foreground">
            Analiza ofertelor nu este disponibilă momentan. Nu afișăm cifre în locul datelor lipsă.
          </p>
        ) : selected.totalRows === 0 ? (
          <p className="text-sm leading-6 text-muted-foreground">
            Nicio ofertă înregistrată în dosarele acestui anunț încă (n=0). Când apar oferte în dosarul de
            tranzacție, aici vezi cât reprezintă față de prețul cerut — doar agregat, fără identitatea părților.
          </p>
        ) : (
          <AnalyticsBody analytics={selected} />
        )}

        {!selectedIsDemo && !unavailable && portfolio.deals > selected.deals ? (
          <p className="mt-4 border-t pt-3 text-sm leading-6 tabular-nums">
            <span className="font-medium">Tot portofoliul (fără demo):</span>{' '}
            n={portfolio.deals} negocieri, n={portfolio.buyerOffers} oferte
            {portfolio.medianRatio !== null
              ? `, ofertă inițială mediană ${formatOfferRatio(portfolio.medianRatio)} din prețul cerut (n=${portfolio.ratioSample})`
              : `, mediană indisponibilă sub n≥${OFFER_MEDIAN_FLOOR}`}
            {portfolio.acceptanceShare !== null
              ? `; ${portfolio.acceptedDeals} din n=${portfolio.closedDeals} negocieri încheiate cu ofertă acceptată (${Math.round(portfolio.acceptanceShare * 100)}%)`
              : ''}
            .
          </p>
        ) : null}

        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
          Doar ofertele din dosarele la care ai acces, agregate fără numele sau datele părților; nimic nu este
          publicat. Raportul folosește prețul cerut înregistrat la trimiterea ofertei, nu prețul de azi.
          Distribuția numără prima ofertă din fiecare negociere, ca revizuirile să nu cântărească de mai multe ori.
          {selected.excludedFromRatios > 0
            ? ` n=${selected.excludedFromRatios} înregistrări cu prețuri inutilizabile sunt excluse din rapoarte.`
            : ''}
          {truncated
            ? ' Citirea este limitată la cele mai recente înregistrări; cifrele acoperă doar acest eșantion.'
            : ''}
        </p>
      </CardContent>
    </Card>
  )
}
