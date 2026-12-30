import Link from 'next/link'
import { monthLabel } from '@/components/price-index/price-index-page'
import { MarketReportActions } from '@/components/market-report/market-report-actions'
import {
  buildMarketReportCsv,
  buildMarketReportText,
  currentReportMonth,
  shiftReportMonth,
  type MarketReport,
  type ZoneMonthCell,
} from '@/lib/market-report'
import { MIN_MEDIAN_SAMPLE, MIN_QUARTILE_SAMPLE } from '@/lib/zone-evidence'
import { formatPrice } from '@/lib/utils'

/**
 * Monthly market report page (Phase 47). Every figure carries its n=;
 * insufficient samples and months outside the recorded range are
 * explicit states, never filled. The snapshot is labelled as of
 * generation, not as the report month. Print drops the picker/actions
 * (print:hidden) and site chrome (global print stylesheet).
 */

const RECORDED_MONTH_LINKS = 12

function percentLabel(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`
}

function CellFigure({ cell }: { cell: ZoneMonthCell }) {
  const point = cell.point
  if (cell.state === 'point' && point && point.medianValue !== null && point.index !== null) {
    return (
      <>
        <span className="font-medium">
          {formatPrice(Math.round(point.medianValue), 'EUR')}
          {cell.kind === 'sale' ? '/m²' : '/lună'}
        </span>{' '}
        <span className="text-muted-foreground">
          · indice {point.index.toFixed(1)} · n={point.sample} ·{' '}
          {point.recordingsInMonth === 0
            ? '0 înregistrări în lună (prețuri înregistrate anterior, încă în vigoare)'
            : `${point.recordingsInMonth} înregistrări în lună`}
          {point.changePercentVsPreviousPoint !== null
            ? ` · ${percentLabel(point.changePercentVsPreviousPoint)} față de punctul suficient anterior` +
              (point.monthsSincePreviousPoint !== null && point.monthsSincePreviousPoint > 1
                ? ` (după o pauză de ${point.monthsSincePreviousPoint - 1} ${point.monthsSincePreviousPoint - 1 === 1 ? 'lună' : 'luni'} fără punct suficient)`
                : '')
            : ' · fără punct suficient anterior'}
        </span>
      </>
    )
  }
  if (cell.state === 'insufficient' && point) {
    return (
      <span className="text-muted-foreground">
        Eșantion insuficient (n={point.sample}, minim {MIN_MEDIAN_SAMPLE}) ·{' '}
        {point.recordingsInMonth} înregistrări în lună
      </span>
    )
  }
  if (cell.state === 'before-first-recorded') {
    return (
      <span className="text-muted-foreground">
        Înainte de prima înregistrare ({cell.firstRecordedMonth ? monthLabel(cell.firstRecordedMonth) : '—'}) — fără date
      </span>
    )
  }
  if (cell.state === 'after-last-recorded') {
    return (
      <span className="text-muted-foreground">
        După ultima înregistrare ({cell.lastRecordedMonth ? monthLabel(cell.lastRecordedMonth) : '—'}) — seria nu se extinde
      </span>
    )
  }
  return <span className="text-muted-foreground">Fără serie înregistrată</span>
}

export interface MarketReportPageProps {
  report: MarketReport
  /** Set when the requested month was invalid/future; report is the default month. */
  monthProblem: 'invalid' | 'future' | null
  requestedMonth: string | null
}

export function MarketReportPage({ report, monthProblem, requestedMonth }: MarketReportPageProps) {
  const { snapshot, coverage } = report
  const currentMonth = currentReportMonth(new Date(report.generatedAt))
  const previousMonth = shiftReportMonth(report.month, -1)
  const nextMonth = shiftReportMonth(report.month, 1)
  const nextIsFuture = nextMonth !== null && nextMonth > currentMonth
  const recordedLinks = report.recordedMonths.slice(-RECORDED_MONTH_LINKS)
  const hiddenRecordedMonths = report.recordedMonths.length - recordedLinks.length
  const generatedLabel = new Intl.DateTimeFormat('ro-RO', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  }).format(new Date(report.generatedAt))

  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
        Raport lunar de piață — {monthLabel(report.month)}
        {report.monthIsPartial ? ' (lună în desfășurare)' : ''}
      </h1>
      <p className="mt-4 max-w-3xl leading-relaxed text-muted-foreground">
        Generat la {generatedLabel} exclusiv din schimbările de preț înregistrate pe
        platformă și din anunțurile publicate la generare. Nu completăm lunile lipsă,
        nu estimăm perioade dinaintea înregistrării și nu prezentăm tendințe fără
        eșantion: fiecare cifră își arată n=-ul, iar golurile sunt declarate.
      </p>

      <form
        method="get"
        action="/raport-piata"
        className="mt-8 flex flex-wrap items-end gap-3 print:hidden"
      >
        <div>
          <label htmlFor="raport-luna" className="text-sm font-medium">
            Luna raportului
          </label>
          <input
            id="raport-luna"
            name="luna"
            type="month"
            defaultValue={report.month}
            max={currentMonth}
            className="mt-1 block min-h-11 rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="min-h-11 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Generează raportul
        </button>
        <nav aria-label="Luni alăturate" className="flex items-center gap-3 text-sm">
          {previousMonth && (
            <Link
              href={`/raport-piata?luna=${previousMonth}`}
              className="inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline"
            >
              ← {monthLabel(previousMonth)}
            </Link>
          )}
          {nextMonth && !nextIsFuture && (
            <Link
              href={`/raport-piata?luna=${nextMonth}`}
              className="inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline"
            >
              {monthLabel(nextMonth)} →
            </Link>
          )}
        </nav>
      </form>

      {monthProblem && (
        <p role="alert" className="mt-4 max-w-3xl rounded-lg border border-dashed border-border bg-card p-4 text-sm leading-relaxed">
          {monthProblem === 'future'
            ? `Luna cerută (${requestedMonth}) este în viitor: nu există înregistrări pentru ea, așa că arătăm raportul lunii implicite, ${monthLabel(report.month)}.`
            : `Luna cerută (${requestedMonth}) nu este o lună validă (format AAAA-LL), așa că arătăm raportul lunii implicite, ${monthLabel(report.month)}.`}
        </p>
      )}

      {recordedLinks.length > 0 && (
        <p className="mt-4 text-sm text-muted-foreground print:hidden">
          Luni cu înregistrări utilizabile:{' '}
          {recordedLinks.map((month, index) => (
            <span key={month}>
              {index > 0 ? ' · ' : ''}
              <Link
                href={`/raport-piata?luna=${month}`}
                className="font-medium text-foreground underline-offset-4 hover:underline"
                aria-current={month === report.month ? 'page' : undefined}
              >
                {monthLabel(month)}
              </Link>
            </span>
          ))}
          {hiddenRecordedMonths > 0
            ? ` (plus ${hiddenRecordedMonths} ${hiddenRecordedMonths === 1 ? 'lună mai veche' : 'luni mai vechi'}, accesibile din selector)`
            : ''}
          .
        </p>
      )}

      <div className="mt-6">
        <MarketReportActions
          month={report.month}
          csv={buildMarketReportCsv(report)}
          text={buildMarketReportText(report)}
        />
      </div>

      {coverage.catalogueIsDemo ? (
        <div className="mt-10 rounded-lg border border-dashed border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            Catalogul demonstrativ nu intră niciodată în raport, iar în acest mediu nu
            sunt încărcate anunțuri reale publicate. Raportul apare automat când există
            anunțuri reale cu schimbări de preț înregistrate.
          </p>
        </div>
      ) : (
        <>
          <section aria-labelledby="raport-schimbari" className="mt-12 border-t border-border pt-6">
            <h2 id="raport-schimbari" className="font-display text-2xl font-medium tracking-tight">
              Schimbări de preț înregistrate în {monthLabel(report.month)}
            </h2>
            {coverage.historyUnavailable ? (
              <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                Istoricul de prețuri nu este încă disponibil în baza de date, așa că nu
                există înregistrări de raportat pentru această lună. Nu înlocuim lipsa
                înregistrărilor cu estimări.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[40rem] text-left text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th scope="col" className="py-2 pr-4 font-medium">Tranzacție</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Înregistrări</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Direcție înregistrată</th>
                      <th scope="col" className="py-2 font-medium">Variație mediană</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.changes.map((entry) => (
                      <tr key={entry.kind} className="border-b border-border/60">
                        <th scope="row" className="py-2 pr-4 font-medium">
                          {entry.kind === 'sale' ? 'Vânzare' : 'Închiriere'}
                        </th>
                        <td className="py-2 pr-4">
                          {entry.recordings} la {entry.distinctListings}{' '}
                          {entry.distinctListings === 1 ? 'anunț' : 'anunțuri'}
                        </td>
                        <td className="py-2 pr-4">
                          creșteri {entry.increased} · scăderi {entry.decreased} · neschimbate{' '}
                          {entry.unchanged}
                          {entry.currencySwitch > 0
                            ? ` · schimbare de monedă ${entry.currencySwitch} (fără direcție)`
                            : ''}
                          {entry.directionUnknown > 0
                            ? ` · direcție necunoscută ${entry.directionUnknown}`
                            : ''}
                        </td>
                        <td className="py-2">
                          {entry.medianPercentChange !== null
                            ? `${percentLabel(entry.medianPercentChange)} (n=${entry.percentSample})`
                            : `Eșantion insuficient (n=${entry.percentSample}, minim ${MIN_MEDIAN_SAMPLE})`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
              Direcția și variația se calculează doar din prețul anterior înregistrat al
              aceleiași schimbări, în aceeași monedă. Un anunț poate avea mai multe
              înregistrări în lună; de aceea arătăm separat numărul de anunțuri distincte.
            </p>
          </section>

          <section aria-labelledby="raport-zone" className="mt-12 border-t border-border pt-6">
            <h2 id="raport-zone" className="font-display text-2xl font-medium tracking-tight">
              Indice pe zone pentru {monthLabel(report.month)}
            </h2>
            {report.zones.length === 0 ? (
              <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                Nicio zonă nu are încă o schimbare de preț înregistrată utilizabilă, așa că
                nu există niciun punct de indice de raportat.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[40rem] text-left text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th scope="col" className="py-2 pr-4 font-medium">Zonă</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Vânzare — mediană €/m²</th>
                      <th scope="col" className="py-2 font-medium">Închiriere — chirie mediană</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.zones.map((row) => (
                      <tr key={row.zone} className="border-b border-border/60 align-top">
                        <th scope="row" className="py-2 pr-4 font-medium">{row.zone}</th>
                        <td className="py-2 pr-4"><CellFigure cell={row.sale} /></td>
                        <td className="py-2"><CellFigure cell={row.rent} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-sm text-muted-foreground">
              Seria completă, lună cu lună:{' '}
              <Link href="/indice-preturi" className="font-medium text-foreground underline-offset-4 hover:underline">
                indicele prețurilor pe zone
              </Link>
              .
            </p>
          </section>

          <section aria-labelledby="raport-instantaneu" className="mt-12 border-t border-border pt-6">
            <h2 id="raport-instantaneu" className="font-display text-2xl font-medium tracking-tight">
              Instantaneu la generare
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
              Anunțurile publicate acum ({generatedLabel}), nu starea din{' '}
              {monthLabel(report.month)}: platforma nu păstrează instantanee lunare ale
              catalogului, așa că nu prezentăm cifrele de azi ca fiind ale lunii raportului.
            </p>
            <ul className="mt-4 max-w-3xl list-disc space-y-2 pl-5 text-sm leading-relaxed tabular-nums">
              <li>
                {snapshot.realListings} anunțuri reale publicate încărcate (vânzare{' '}
                {snapshot.saleCount}, închiriere {snapshot.rentCount}
                {snapshot.otherTransactionCount > 0
                  ? `, alt tip de tranzacție ${snapshot.otherTransactionCount}`
                  : ''}
                ) în {snapshot.zonesWithRealListings}{' '}
                {snapshot.zonesWithRealListings === 1 ? 'zonă' : 'zone'}
                {snapshot.demoExcluded > 0 ? `; ${snapshot.demoExcluded} anunțuri demo excluse` : ''}
                {snapshot.unpublishedExcluded > 0
                  ? `; ${snapshot.unpublishedExcluded} nepublicate excluse`
                  : ''}
                {snapshot.withoutZone > 0 ? `; ${snapshot.withoutZone} fără zonă` : ''}.
              </li>
              <li>
                {snapshot.medianPricePerSqm !== null ? (
                  <>
                    Mediană vânzare {formatPrice(Math.round(snapshot.medianPricePerSqm), 'EUR')}/m²
                    (n={snapshot.saleSample})
                    {snapshot.pricePerSqmQ1 !== null && snapshot.pricePerSqmQ3 !== null
                      ? `, interval intercuartilic ${formatPrice(Math.round(snapshot.pricePerSqmQ1), 'EUR')}–${formatPrice(Math.round(snapshot.pricePerSqmQ3), 'EUR')}/m²`
                      : `; interval intercuartilic neafișat (minim ${MIN_QUARTILE_SAMPLE})`}
                    .
                  </>
                ) : (
                  <>Mediană vânzare neafișată: eșantion insuficient (n={snapshot.saleSample}, minim {MIN_MEDIAN_SAMPLE}).</>
                )}
              </li>
              <li>
                {snapshot.medianRent !== null ? (
                  <>Chirie mediană {formatPrice(Math.round(snapshot.medianRent), 'EUR')}/lună (n={snapshot.rentSample}).</>
                ) : (
                  <>Chirie mediană neafișată: eșantion insuficient (n={snapshot.rentSample}, minim {MIN_MEDIAN_SAMPLE}).</>
                )}
              </li>
              {snapshot.byType.length > 0 && (
                <li>
                  Pe tip: {snapshot.byType.map((entry) => `${entry.label} ${entry.count}`).join(' · ')}.
                </li>
              )}
              {snapshot.byRooms.length > 0 && (
                <li>
                  Pe camere: {snapshot.byRooms.map((entry) => `${entry.label} ${entry.count}`).join(' · ')}.
                </li>
              )}
              <li>
                Anunțuri create în {monthLabel(report.month)} și încă publicate:{' '}
                {snapshot.createdInMonthStillPublished}. Cele create atunci și retrase
                între timp lipsesc, deci nu este numărul complet al intrărilor din lună
                {snapshot.createdDateUnusable > 0
                  ? `; ${snapshot.createdDateUnusable} anunțuri au dată de creare neutilizabilă și sunt excluse din acest număr`
                  : ''}
                .
              </li>
            </ul>
          </section>
        </>
      )}

      <section aria-labelledby="raport-goluri" className="mt-12 border-t border-border pt-6">
        <h2 id="raport-goluri" className="font-display text-2xl font-medium tracking-tight">
          Acoperire și goluri
        </h2>
        {!coverage.catalogueIsDemo && (
          <p className="mt-4 max-w-3xl text-sm leading-relaxed tabular-nums text-muted-foreground">
            {coverage.recordingsUsed}{' '}
            {coverage.recordingsUsed === 1
              ? 'schimbare înregistrată folosită în indice'
              : 'schimbări înregistrate folosite în indice'}
            {coverage.firstRecordedMonth && coverage.lastRecordedMonth
              ? ` · ${monthLabel(coverage.firstRecordedMonth)} – ${monthLabel(coverage.lastRecordedMonth)}`
              : ''}
            {coverage.excludedInitial > 0
              ? ` · ${coverage.excludedInitial} prețuri inițiale excluse`
              : ''}
            {coverage.excludedUnusable > 0
              ? ` · ${coverage.excludedUnusable} înregistrări neutilizabile excluse (monedă, preț, suprafață sau dată)`
              : ''}
            {coverage.excludedListing > 0
              ? ` · ${coverage.excludedListing} înregistrări pentru anunțuri demo, nepublicate sau necunoscute excluse`
              : ''}
            .
          </p>
        )}
        <ul className="mt-4 max-w-3xl list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          {report.gapNotes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="raport-metodologie" className="mt-12 border-t border-border pt-6">
        <h2 id="raport-metodologie" className="font-display text-2xl font-medium tracking-tight">
          Metodologie
        </h2>
        <ul className="mt-4 max-w-3xl list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>
            Sursa unică pentru secțiunile pe lună: istoricul de prețuri scris automat la
            fiecare modificare de preț, la fel ca{' '}
            <Link href="/indice-preturi" className="font-medium text-foreground underline-offset-4 hover:underline">
              indicele pe zone
            </Link>
            . Prețurile inițiale de la publicare sunt excluse, pentru că pentru anunțurile
            mai vechi decât înregistrarea ele sunt datate la crearea anunțului și ar
            inventa istorie.
          </li>
          <li>
            Punctul unei zone pentru luna raportului este mediana prețului înregistrat în
            vigoare la sfârșitul lunii (vânzare €/m², închiriere €/lună, serii separate,
            doar EUR). O lună fără înregistrări noi păstrează prețurile anterioare și este
            etichetată ca atare; lunile din afara intervalului înregistrat sunt goluri
            declarate, nu puncte.
          </li>
          <li>
            Sub {MIN_MEDIAN_SAMPLE} anunțuri nu afișăm mediane, doar n= și starea de
            eșantion insuficient. Variația față de punctul anterior numește pauzele fără
            punct suficient; nu o numim tendință.
          </li>
          <li>
            Lunile sunt luni calendaristice UTC, ca în indice. Zona, suprafața și tipul
            tranzacției sunt valorile curente ale anunțului, iar în raport intră doar
            anunțurile încă publicate la generare.
          </li>
          <li>
            Anunțurile demonstrative nu intră niciodată în calcul. Valorile orientative pe
            zonă și seria săptămânală veche nu sunt folosite: nu au proveniență
            verificabilă.
          </li>
        </ul>
        <p className="mt-6 text-sm text-muted-foreground print:hidden">
          Vezi și{' '}
          <Link href="/analiza-piata" className="font-medium text-foreground underline-offset-4 hover:underline">
            analiza de piață
          </Link>{' '}
          și{' '}
          <Link href="/zone" className="font-medium text-foreground underline-offset-4 hover:underline">
            zonele cu dovezi
          </Link>
          .
        </p>
      </section>
    </main>
  )
}
