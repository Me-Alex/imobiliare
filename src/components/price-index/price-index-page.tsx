import Link from 'next/link'
import type { PriceIndexResult, PriceIndexSeries } from '@/lib/price-index'
import { MIN_MEDIAN_SAMPLE, normalizeZoneName } from '@/lib/zone-evidence'
import { formatPrice } from '@/lib/utils'

/**
 * Zone price index page (Phase 32). Every point shows its n= and how many
 * price changes were actually recorded that month; months below the
 * sample floor are an explicit insufficient state, and months with zero
 * recordings are labelled as carried recorded prices. No chart line is
 * drawn across gaps — the table is the series.
 */

export function monthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number)
  if (!year || !monthNumber) return month
  const label = new Intl.DateTimeFormat('ro-RO', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)))
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/** Shared with the rent index (Phase 65) so both series render identically. */
export function SeriesTable({ series }: { series: PriceIndexSeries }) {
  const sale = series.kind === 'sale'
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold">
        {sale ? 'Vânzare — mediană €/m²' : 'Închiriere — chirie mediană €/lună'}
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {series.recordings} {series.recordings === 1 ? 'schimbare înregistrată' : 'schimbări înregistrate'}{' '}
        la {series.properties} {series.properties === 1 ? 'anunț' : 'anunțuri'} ·{' '}
        {monthLabel(series.firstRecordedMonth)} – {monthLabel(series.lastRecordedMonth)}
        {series.baseMonth
          ? ` · bază indice 100: ${monthLabel(series.baseMonth)}`
          : ' · niciun punct nu atinge eșantionul minim'}
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-sm tabular-nums">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">Lună</th>
              <th scope="col" className="py-2 pr-4 font-medium">Indice</th>
              <th scope="col" className="py-2 pr-4 font-medium">{sale ? 'Mediană €/m²' : 'Chirie mediană'}</th>
              <th scope="col" className="py-2 pr-4 font-medium">n=</th>
              <th scope="col" className="py-2 pr-4 font-medium">Înregistrări în lună</th>
              <th scope="col" className="py-2 font-medium">Față de punctul anterior</th>
            </tr>
          </thead>
          <tbody>
            {series.points.map((point) => (
              <tr key={point.month} className="border-b border-border/60">
                <th scope="row" className="py-2 pr-4 font-medium">{monthLabel(point.month)}</th>
                {point.sufficient && point.index !== null && point.medianValue !== null ? (
                  <>
                    <td className="py-2 pr-4">{point.index.toFixed(1)}</td>
                    <td className="py-2 pr-4">
                      {formatPrice(Math.round(point.medianValue), 'EUR')}
                      {sale ? '/m²' : '/lună'}
                    </td>
                  </>
                ) : (
                  <td className="py-2 pr-4 text-muted-foreground" colSpan={2}>
                    Eșantion insuficient (minim {MIN_MEDIAN_SAMPLE})
                  </td>
                )}
                <td className="py-2 pr-4">{point.sample}</td>
                <td className="py-2 pr-4">
                  {point.recordingsInMonth === 0
                    ? '0 — prețuri înregistrate anterior, încă în vigoare'
                    : point.recordingsInMonth}
                </td>
                <td className="py-2">
                  {point.changePercentVsPreviousPoint === null
                    ? '—'
                    : `${point.changePercentVsPreviousPoint >= 0 ? '+' : ''}${point.changePercentVsPreviousPoint.toFixed(1)}%` +
                      (point.monthsSincePreviousPoint !== null && point.monthsSincePreviousPoint > 1
                        ? ` (după o pauză de ${point.monthsSincePreviousPoint - 1} ${point.monthsSincePreviousPoint - 1 === 1 ? 'lună' : 'luni'} fără punct suficient)`
                        : '')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export interface PriceIndexPageProps {
  result: PriceIndexResult
  /** Demo catalogue is being served; it never enters the index. */
  catalogueIsDemo: boolean
  /** History table absent/unreadable (pre-migration). */
  historyUnavailable: boolean
  /** More recordings exist beyond the bounded read. */
  truncated: boolean
  historyLimit: number
}

export function PriceIndexPage({
  result,
  catalogueIsDemo,
  historyUnavailable,
  truncated,
  historyLimit,
}: PriceIndexPageProps) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
        Indicele prețurilor pe zone
      </h1>
      <p className="mt-4 max-w-3xl leading-relaxed text-muted-foreground">
        Evoluția lunară a prețurilor cerute, calculată exclusiv din schimbările
        de preț înregistrate pe platformă. Nu completăm lunile lipsă, nu
        estimăm perioade dinaintea înregistrării și nu amestecăm vânzarea cu
        închirierea: fiecare punct își arată mărimea eșantionului (n=).
      </p>
      <p className="mt-3 text-sm">
        <Link href="/raport-piata" className="font-medium underline-offset-4 hover:underline">
          Generează raportul lunar de piață
        </Link>{' '}
        <span className="text-muted-foreground">
          — aceeași sursă înregistrată, pentru o lună aleasă, printabil/PDF, CSV și text.
        </span>
        {' · '}
        <Link href="/indice-chirii" className="font-medium underline-offset-4 hover:underline">
          Indicele chiriilor înregistrate
        </Link>{' '}
        <span className="text-muted-foreground">
          — seria de chirii pe toată platforma, separat de chiriile cerute acum.
        </span>
      </p>

      {catalogueIsDemo ? (
        <div className="mt-10 rounded-lg border border-dashed border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            Catalogul demonstrativ nu intră niciodată în indice, iar în acest
            mediu nu sunt încărcate anunțuri reale publicate. Indicele apare
            automat când există anunțuri reale cu schimbări de preț înregistrate.
          </p>
        </div>
      ) : historyUnavailable ? (
        <div className="mt-10 rounded-lg border border-dashed border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            Istoricul de prețuri nu este încă disponibil în baza de date, așa că
            nu există încă niciun punct de indice de afișat. Nu înlocuim lipsa
            înregistrărilor cu estimări.
          </p>
        </div>
      ) : result.zones.length === 0 ? (
        <div className="mt-10 rounded-lg border border-dashed border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            Niciun anunț publicat nu are încă o schimbare de preț înregistrată
            utilizabilă, așa că nu există niciun punct de indice. Seria începe
            de la prima schimbare înregistrată, nu de la publicarea anunțului.
          </p>
          <p className="mt-3">
            <Link href="/zone" className="font-medium text-foreground underline-offset-4 hover:underline">
              Vezi zonele și anunțurile curente
            </Link>
          </p>
        </div>
      ) : (
        <>
          <p className="mt-6 text-sm tabular-nums text-muted-foreground">
            {result.recordingsUsed}{' '}
            {result.recordingsUsed === 1 ? 'schimbare înregistrată folosită' : 'schimbări înregistrate folosite'}
            {result.firstRecordedMonth && result.lastRecordedMonth
              ? ` · ${monthLabel(result.firstRecordedMonth)} – ${monthLabel(result.lastRecordedMonth)}`
              : ''}
            {result.excludedInitial > 0
              ? ` · ${result.excludedInitial} prețuri inițiale excluse (vezi metodologia)`
              : ''}
            {truncated
              ? ` · citirea e mărginită la cele mai recente ${historyLimit} înregistrări și pot exista unele mai vechi neincluse`
              : ''}
          </p>
          {result.zones.map((zone) => (
            <section
              key={zone.zone}
              id={`zona-${normalizeZoneName(zone.zone).replace(/\s+/g, '-')}`}
              className="mt-10 border-t border-border pt-6"
            >
              <h2 className="font-display text-2xl font-medium tracking-tight">{zone.zone}</h2>
              {zone.sale && <SeriesTable series={zone.sale} />}
              {zone.rent && <SeriesTable series={zone.rent} />}
            </section>
          ))}
          {result.zonesWithoutRecordings.length > 0 && (
            <p className="mt-10 text-sm leading-relaxed text-muted-foreground">
              Zone cu anunțuri publicate, dar fără nicio schimbare de preț
              înregistrată utilizabilă — fără punct de indice:{' '}
              {result.zonesWithoutRecordings.join(', ')}.
            </p>
          )}
        </>
      )}

      <section aria-labelledby="metodologie-indice" className="mt-12 border-t border-border pt-6">
        <h2 id="metodologie-indice" className="font-display text-2xl font-medium tracking-tight">
          Metodologie
        </h2>
        <ul className="mt-4 max-w-3xl list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>
            Sursa unică: tabelul de istoric al prețurilor, scris automat la
            fiecare modificare de preț a unui anunț. Prețurile inițiale de la
            publicare sunt excluse: pentru anunțurile mai vechi decât
            înregistrarea, prețul inițial păstrat este cel de la pornirea
            înregistrării, dar datat la crearea anunțului — a-l folosi ca punct
            în timp ar inventa istorie. Un anunț intră în indice la prima sa
            schimbare de preț înregistrată.
          </li>
          <li>
            Punctul unei luni este mediana prețului înregistrat în vigoare la
            sfârșitul lunii (ultimul preț înregistrat al fiecărui anunț).
            Vânzarea folosește €/m², închirierea chiria lunară; seriile sunt
            separate. Doar prețuri în EUR; celelalte sunt excluse.
          </li>
          <li>
            O lună fără înregistrări noi păstrează prețurile înregistrate
            anterior, încă în vigoare, și este etichetată ca atare (0
            înregistrări în lună). Nu interpolăm și nu extindem seria înainte
            de prima sau după ultima schimbare înregistrată.
          </li>
          <li>
            Sub {MIN_MEDIAN_SAMPLE} anunțuri în eșantion nu afișăm mediană sau
            indice, doar n= și starea de eșantion insuficient. Indicele 100
            este primul punct cu eșantion suficient din zonă.
          </li>
          <li>
            Zona, suprafața și tipul tranzacției sunt valorile curente ale
            anunțului (istoricul nu le înregistrează), iar în indice intră doar
            anunțurile încă publicate. Compoziția eșantionului se schimbă deci
            în timp — de aceea fiecare punct își arată n=-ul, iar variația
            față de punctul anterior nu este o variație de prețuri tranzacționate.
          </li>
          <li>
            Anunțurile demonstrative nu intră niciodată în calcul.
          </li>
        </ul>
      </section>
    </main>
  )
}
