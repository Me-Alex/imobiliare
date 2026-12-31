import Link from 'next/link'
import { monthLabel, SeriesTable } from '@/components/price-index/price-index-page'
import type { AskingRentFigure, RentIndexResult } from '@/lib/rent-index'
import { MIN_MEDIAN_SAMPLE, normalizeZoneName } from '@/lib/zone-evidence'
import { formatPrice } from '@/lib/utils'

/**
 * Rent index page (Phase 65). Two figures, kept apart on purpose:
 * recorded rent changes over time (Phase 32 engine, gaps labelled) and
 * the current asking-rent snapshot. Asking is never presented as a
 * transacted or market rent, and deposit/advance stay separate lines.
 */

function AskingFigure({ figure, suffix }: { figure: AskingRentFigure; suffix: string }) {
  if (!figure.sufficient || figure.medianRent === null) {
    return (
      <span className="text-muted-foreground">
        Eșantion insuficient (n={figure.sample}, minim {MIN_MEDIAN_SAMPLE})
      </span>
    )
  }
  return (
    <span>
      {formatPrice(Math.round(figure.medianRent), 'EUR')}
      {suffix} <span className="text-muted-foreground">(n={figure.sample})</span>
    </span>
  )
}

export interface RentIndexPageProps {
  result: RentIndexResult
  catalogueIsDemo: boolean
  historyUnavailable: boolean
  truncated: boolean
  historyLimit: number
  catalogueLimit: number
}

export function RentIndexPage({
  result,
  catalogueIsDemo,
  historyUnavailable,
  truncated,
  historyLimit,
  catalogueLimit,
}: RentIndexPageProps) {
  const { platformSeries, gaps } = result
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
        Indicele chiriilor înregistrate
      </h1>
      <p className="mt-4 max-w-3xl leading-relaxed text-muted-foreground">
        Două cifre diferite, afișate separat și niciodată amestecate:{' '}
        <strong className="font-medium text-foreground">chiriile înregistrate în timp</strong>{' '}
        (schimbările de chirie consemnate pe platformă, lună cu lună, cu pauzele
        declarate) și{' '}
        <strong className="font-medium text-foreground">chiriile cerute acum</strong>{' '}
        în anunțurile publicate. Niciuna nu este o chirie tranzacționată sau
        contractată și niciuna nu pretinde că este „chiria pieței”.
      </p>
      <p className="mt-3 text-sm">
        <Link href="/indice-preturi" className="font-medium underline-offset-4 hover:underline">
          Indicele prețurilor pe zone
        </Link>{' '}
        <span className="text-muted-foreground">
          — aceeași sursă înregistrată, cu seriile complete pe zone pentru vânzare și închiriere.
        </span>
      </p>

      {catalogueIsDemo ? (
        <div className="mt-10 rounded-lg border border-dashed border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            Catalogul demonstrativ nu intră niciodată în indice
            {result.excludedDemoRent > 0
              ? ` (${result.excludedDemoRent} ${result.excludedDemoRent === 1 ? 'anunț demonstrativ de închiriere exclus' : 'anunțuri demonstrative de închiriere excluse'})`
              : ''}
            , iar în acest mediu nu sunt încărcate anunțuri reale publicate.
            Indicele apare automat când există anunțuri reale de închiriere cu
            schimbări de chirie înregistrate.
          </p>
        </div>
      ) : (
        <>
          <section aria-labelledby="chirii-inregistrate" className="mt-10 border-t border-border pt-6">
            <h2 id="chirii-inregistrate" className="font-display text-2xl font-medium tracking-tight">
              Chirii înregistrate în timp — toată platforma
            </h2>
            {historyUnavailable ? (
              <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                Istoricul de prețuri nu este încă disponibil în baza de date,
                așa că nu există încă niciun punct înregistrat de afișat. Nu
                înlocuim lipsa înregistrărilor cu estimări; instantaneul de
                chirii cerute de mai jos rămâne valabil ca atare.
              </p>
            ) : !platformSeries || !gaps ? (
              <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                Niciun anunț de închiriere publicat nu are încă o schimbare de
                chirie înregistrată utilizabilă, așa că nu există niciun punct
                de indice. Seria începe de la prima schimbare înregistrată, nu
                de la publicarea anunțului.
              </p>
            ) : (
              <>
                <p className="mt-4 max-w-3xl text-sm leading-relaxed tabular-nums text-muted-foreground">
                  {platformSeries.recordings}{' '}
                  {platformSeries.recordings === 1 ? 'schimbare de chirie înregistrată' : 'schimbări de chirie înregistrate'}{' '}
                  la {platformSeries.properties}{' '}
                  {platformSeries.properties === 1 ? 'anunț' : 'anunțuri'} ·{' '}
                  {monthLabel(platformSeries.firstRecordedMonth)} –{' '}
                  {monthLabel(platformSeries.lastRecordedMonth)} ·{' '}
                  {gaps.monthsWithRecordings} din {gaps.totalMonths}{' '}
                  {gaps.totalMonths === 1 ? 'lună are' : 'luni au'} înregistrări noi
                  {gaps.monthsWithoutRecordings > 0
                    ? `; ${gaps.monthsWithoutRecordings} ${gaps.monthsWithoutRecordings === 1 ? 'lună păstrează' : 'luni păstrează'} chiriile înregistrate anterior, încă în vigoare (cea mai lungă pauză: ${gaps.longestGapMonths} ${gaps.longestGapMonths === 1 ? 'lună' : 'luni'})`
                    : ''}
                  {gaps.insufficientMonths > 0
                    ? `; ${gaps.insufficientMonths} ${gaps.insufficientMonths === 1 ? 'lună este' : 'luni sunt'} sub eșantionul minim și nu arată mediană`
                    : ''}
                  {result.excludedInitial > 0
                    ? ` · ${result.excludedInitial} chirii inițiale excluse (vezi metodologia)`
                    : ''}
                  {result.excludedUnusableRecordings > 0
                    ? ` · ${result.excludedUnusableRecordings} înregistrări excluse (altă monedă, valoare nevalidă sau dată viitoare)`
                    : ''}
                  {truncated
                    ? ` · citirea e mărginită la cele mai recente ${historyLimit} înregistrări și pot exista unele mai vechi neincluse`
                    : ''}
                  .
                </p>
                <SeriesTable series={platformSeries} />
              </>
            )}
          </section>

          {result.zones.length > 0 && (
            <section aria-labelledby="chirii-pe-zone" className="mt-12 border-t border-border pt-6">
              <h2 id="chirii-pe-zone" className="font-display text-2xl font-medium tracking-tight">
                Pe zone: înregistrat vs. cerut acum
              </h2>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                Coloana înregistrată este ultimul punct lunar cu eșantion
                suficient din seria zonei; coloana cerută este instantaneul de
                azi. Sunt perioade și eșantioane diferite — nu le comparați ca
                pe o variație.
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[44rem] text-left text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th scope="col" className="py-2 pr-4 font-medium">Zonă</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Ultima mediană înregistrată</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Înregistrări</th>
                      <th scope="col" className="py-2 font-medium">Chirie mediană cerută acum</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.zones.map((zone) => (
                      <tr key={zone.zone} className="border-b border-border/60">
                        <th scope="row" className="py-2 pr-4 font-medium">
                          {zone.recordings > 0 ? (
                            <Link
                              href={`/indice-preturi#zona-${normalizeZoneName(zone.zone).replace(/\s+/g, '-')}`}
                              className="underline-offset-4 hover:underline"
                            >
                              {zone.zone}
                            </Link>
                          ) : (
                            zone.zone
                          )}
                        </th>
                        <td className="py-2 pr-4">
                          {zone.latestSufficient ? (
                            <>
                              {formatPrice(Math.round(zone.latestSufficient.medianRent), 'EUR')}/lună{' '}
                              <span className="text-muted-foreground">
                                ({monthLabel(zone.latestSufficient.month)}, n={zone.latestSufficient.sample},
                                indice {zone.latestSufficient.index.toFixed(1)})
                              </span>
                            </>
                          ) : zone.recordedInsufficientOnly ? (
                            <span className="text-muted-foreground">
                              Eșantion insuficient în fiecare lună înregistrată
                              {zone.lastRecordedMonth
                                ? ` (ultima înregistrare: ${monthLabel(zone.lastRecordedMonth)})`
                                : ''}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Nicio schimbare înregistrată</span>
                          )}
                        </td>
                        <td className="py-2 pr-4">
                          {zone.recordings}
                          {zone.recordings > 0 && (
                            <span className="text-muted-foreground">
                              {' '}la {zone.recordedProperties}{' '}
                              {zone.recordedProperties === 1 ? 'anunț' : 'anunțuri'}
                            </span>
                          )}
                        </td>
                        <td className="py-2">
                          <AskingFigure figure={zone.asking} suffix="/lună" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {result.zonesWithoutRecordings.length > 0 && (
                <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                  Zone cu anunțuri de închiriere publicate, dar fără nicio
                  schimbare de chirie înregistrată utilizabilă:{' '}
                  {result.zonesWithoutRecordings.join(', ')}.
                </p>
              )}
            </section>
          )}

          <section aria-labelledby="chirii-cerute-acum" className="mt-12 border-t border-border pt-6">
            <h2 id="chirii-cerute-acum" className="font-display text-2xl font-medium tracking-tight">
              Chirii cerute acum — instantaneu
            </h2>
            <dl className="mt-4 max-w-3xl space-y-2 text-sm leading-relaxed">
              <div>
                <dt className="inline font-medium">Chirie mediană cerută: </dt>
                <dd className="inline">
                  <AskingFigure figure={result.asking} suffix="/lună" />
                </dd>
              </div>
              <div>
                <dt className="inline font-medium">Garanție mediană declarată (separat de chirie): </dt>
                <dd className="inline">
                  <AskingFigure figure={result.deposit} suffix="" />
                  {result.depositExcludedNonEur > 0 && (
                    <span className="text-muted-foreground">
                      {' '}· {result.depositExcludedNonEur}{' '}
                      {result.depositExcludedNonEur === 1 ? 'garanție declarată în altă monedă, exclusă' : 'garanții declarate în altă monedă, excluse'}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="inline font-medium">Chirie în avans declarată, mediană (separat de chirie): </dt>
                <dd className="inline">
                  {result.advance.sufficient && result.advance.medianMonths !== null ? (
                    <>
                      {result.advance.medianMonths}{' '}
                      {result.advance.medianMonths === 1 ? 'lună' : 'luni'}{' '}
                      <span className="text-muted-foreground">(n={result.advance.sample})</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">
                      Eșantion insuficient (n={result.advance.sample}, minim {MIN_MEDIAN_SAMPLE})
                    </span>
                  )}
                </dd>
              </div>
            </dl>
            <p className="mt-4 max-w-3xl text-sm leading-relaxed tabular-nums text-muted-foreground">
              Instantaneul acoperă anunțurile de închiriere publicate încărcate
              pentru această pagină (scanare mărginită la {catalogueLimit} de
              anunțuri publicate). Doar chirii în EUR intră în mediană
              {result.askingExcludedByCurrency.length > 0
                ? `; excluse pe monede: ${result.askingExcludedByCurrency
                    .map((entry) => `${entry.count} în ${entry.currency}`)
                    .join(', ')}`
                : ''}
              {result.askingExcludedInvalidPrice > 0
                ? `; ${result.askingExcludedInvalidPrice} cu chirie EUR nevalidă`
                : ''}
              {result.askingWithoutZone > 0
                ? `; ${result.askingWithoutZone} din eșantion nu au zonă înregistrată și apar doar în cifra platformei`
                : ''}
              {result.excludedDemoRent > 0
                ? `; ${result.excludedDemoRent} anunțuri demonstrative excluse`
                : ''}
              . Garanția și avansul sunt condiții declarate de proprietari și
              nu sunt adunate la chirie.
            </p>
          </section>
        </>
      )}

      <section aria-labelledby="metodologie-chirii" className="mt-12 border-t border-border pt-6">
        <h2 id="metodologie-chirii" className="font-display text-2xl font-medium tracking-tight">
          Metodologie
        </h2>
        <ul className="mt-4 max-w-3xl list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>
            Seria înregistrată folosește exclusiv istoricul de prețuri scris
            automat la fiecare modificare. Chiriile inițiale de la publicare
            sunt excluse: pentru anunțurile mai vechi decât înregistrarea,
            valoarea inițială păstrată este cea de la pornirea înregistrării,
            dar datată la crearea anunțului — a o folosi ca punct în timp ar
            inventa istorie. Un anunț intră în serie la prima sa schimbare de
            chirie înregistrată.
          </li>
          <li>
            Punctul unei luni este mediana chiriei înregistrate în vigoare la
            sfârșitul lunii (ultima chirie înregistrată a fiecărui anunț).
            O lună fără înregistrări noi păstrează chiriile înregistrate
            anterior și este etichetată ca pauză (0 înregistrări în lună). Nu
            interpolăm, nu completăm luni lipsă și nu extindem seria înainte
            de prima sau după ultima schimbare înregistrată.
          </li>
          <li>
            Sub {MIN_MEDIAN_SAMPLE} anunțuri în eșantion nu afișăm mediană sau
            indice, doar n= și starea de eșantion insuficient. Indicele 100
            este primul punct cu eșantion suficient.
          </li>
          <li>
            Instantaneul „cerut acum” este mediana chiriilor cerute azi în
            anunțurile publicate. Nu este o chirie tranzacționată, contractată
            sau „a pieței” și nu este amestecat cu seria înregistrată.
          </li>
          <li>
            Doar EUR în fiecare cifră; celelalte monede sunt excluse și
            numărate, niciodată convertite sau amestecate. Garanția și chiria
            în avans declarate sunt mediane separate și nu intră în chirie.
          </li>
          <li>
            Zona și tipul tranzacției sunt valorile curente ale anunțului
            (istoricul nu le înregistrează), iar în serie intră doar
            anunțurile încă publicate, cu zonă înregistrată. Compoziția
            eșantionului se schimbă deci în timp — de aceea fiecare punct își
            arată n=-ul. Anunțurile demonstrative nu intră niciodată în calcul.
          </li>
        </ul>
      </section>
    </main>
  )
}
