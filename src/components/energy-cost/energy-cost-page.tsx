import Link from 'next/link'
import type {
  CoverageFigure,
  CurrencyMedianFigure,
  EnergyCostTransparencyResult,
} from '@/lib/energy-cost-transparency'
import { MIN_MEDIAN_SAMPLE } from '@/lib/zone-evidence'
import { formatPrice } from '@/lib/utils'

/**
 * Energy / cost transparency page (Phase 66). Aggregates come only from
 * the declared Phase 5 trust fields; unknowns are counted against a
 * stated denominator and never imputed. Declared is shown apart from
 * administratively verified (per listing), expired certificates count
 * as expired, monthly costs stay per currency, and medians/shares are
 * hidden below n<3. No savings claim, no benchmark.
 */

function percent(value: number): string {
  return `${value.toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%`
}

function CoverageLine({ label, figure }: { label: string; figure: CoverageFigure }) {
  return (
    <p className="tabular-nums">
      {label}: <strong className="font-medium text-foreground">n={figure.declared}</strong> din{' '}
      {figure.denominator} anunțuri eligibile
      {figure.declaredSharePercent !== null ? ` (${percent(figure.declaredSharePercent)})` : ''};{' '}
      necunoscut la n={figure.unknown}.
    </p>
  )
}

function CurrencyMedians({
  figures,
  suffix,
}: {
  figures: CurrencyMedianFigure[]
  suffix: string
}) {
  if (figures.length === 0) {
    return <p className="text-muted-foreground">Nicio sumă declarată cu monedă.</p>
  }
  return (
    <ul className="space-y-1 tabular-nums">
      {figures.map((figure) => (
        <li key={figure.currency}>
          {figure.currency}:{' '}
          {figure.sufficient && figure.medianAmount !== null ? (
            <>
              mediană declarată {formatPrice(Math.round(figure.medianAmount), figure.currency)}
              {suffix} <span className="text-muted-foreground">(n={figure.sample})</span>
            </>
          ) : (
            <span className="text-muted-foreground">
              eșantion insuficient pentru mediană (n={figure.sample}, minim {MIN_MEDIAN_SAMPLE})
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

export interface EnergyCostPageProps {
  result: EnergyCostTransparencyResult
  catalogueIsDemo: boolean
  catalogueLimit: number
}

export function EnergyCostPage({ result, catalogueIsDemo, catalogueLimit }: EnergyCostPageProps) {
  const { energy, certificate, monthlyCosts, commission, verification } = result
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
        Transparență energetică și de costuri
      </h1>
      <p className="mt-4 max-w-3xl leading-relaxed text-muted-foreground">
        Ce declară anunțurile publicate despre{' '}
        <strong className="font-medium text-foreground">clasa energetică</strong>,{' '}
        <strong className="font-medium text-foreground">costurile lunare</strong> și{' '}
        <strong className="font-medium text-foreground">comision</strong> — și, la fel de vizibil,
        ce rămâne <strong className="font-medium text-foreground">necunoscut</strong>. Cifrele vin
        doar din câmpurile declarate în anunț; lipsurile sunt numărate, niciodată completate cu
        estimări, iar o clasă energetică mai bună nu este prezentată aici ca o economie garantată.
      </p>

      {catalogueIsDemo ? (
        <div className="mt-10 rounded-lg border border-dashed border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            Catalogul demonstrativ nu intră niciodată în aceste cifre
            {result.excludedDemo > 0
              ? ` (${result.excludedDemo} ${result.excludedDemo === 1 ? 'anunț demonstrativ exclus' : 'anunțuri demonstrative excluse'})`
              : ''}
            , iar în acest mediu nu sunt încărcate anunțuri reale publicate. Pagina se completează
            automat când există anunțuri reale cu câmpuri de transparență declarate.
          </p>
        </div>
      ) : (
        <>
          <section aria-labelledby="acoperire" className="mt-10 border-t border-border pt-6">
            <h2 id="acoperire" className="font-display text-2xl font-medium tracking-tight">
              Acoperire pe platformă
            </h2>
            <div className="mt-4 max-w-3xl space-y-2 text-sm leading-relaxed text-muted-foreground">
              <p className="tabular-nums">
                Numitorul comun: n={result.eligible} anunțuri publicate, nedemonstrative (
                {result.byTransaction.sale} de vânzare, {result.byTransaction.rent} de închiriere
                {result.byTransaction.other > 0
                  ? `, ${result.byTransaction.other} de alt tip`
                  : ''}
                )
                {result.excludedDemo > 0
                  ? `; excluse din cifre: ${result.excludedDemo} demonstrative`
                  : ''}
                {result.excludedUnpublished > 0
                  ? `, ${result.excludedUnpublished} nepublicate`
                  : ''}
                .
              </p>
              <CoverageLine label="Clasă energetică declarată" figure={energy} />
              <CoverageLine label="Costuri lunare declarate" figure={monthlyCosts} />
              <CoverageLine label="Comision declarat" figure={commission} />
              <p className="tabular-nums">
                Verificate administrativ (verificarea este pe anunț, nu pe câmp): n=
                {verification.verified} din {result.eligible}; neverificate sau respinse: n=
                {verification.notVerified}. Restul valorilor de pe această pagină sunt declarate de
                publicator, nu verificate.
              </p>
            </div>
          </section>

          <section aria-labelledby="clasa-energetica" className="mt-10 border-t border-border pt-6">
            <h2 id="clasa-energetica" className="font-display text-2xl font-medium tracking-tight">
              Clasă energetică declarată
            </h2>
            <div className="mt-4 max-w-3xl space-y-3 text-sm leading-relaxed text-muted-foreground">
              <ul className="space-y-1 tabular-nums">
                {energy.distribution.map((entry) => (
                  <li key={entry.energyClass}>
                    Clasa {entry.energyClass}: n={entry.count}
                    {entry.sharePercent !== null
                      ? ` (${percent(entry.sharePercent)} din clasele declarate, n=${energy.declared})`
                      : ''}
                  </li>
                ))}
              </ul>
              {energy.declared < MIN_MEDIAN_SAMPLE ? (
                <p>
                  Sub eșantionul minim (n={energy.declared}, minim {MIN_MEDIAN_SAMPLE}) nu afișăm
                  ponderi procentuale, doar numărătorile.
                </p>
              ) : null}
              {energy.invalidClass > 0 ? (
                <p className="tabular-nums">
                  Valori de clasă în afara intervalului A–G, excluse din distribuție: n=
                  {energy.invalidClass}.
                </p>
              ) : null}
              <p className="tabular-nums">
                Certificat energetic: număr declarat la n={certificate.numberDeclared} anunțuri;
                dată de expirare declarată la n={certificate.expiryDeclared}, dintre care expirate
                n={certificate.expired} (numărate ca expirate, nu ca valabile), neexpirate încă n=
                {certificate.notYetExpired}
                {certificate.invalidExpiry > 0
                  ? `, cu dată neinterpretabilă n=${certificate.invalidExpiry}`
                  : ''}
                ; fără dată de expirare declarată: n={certificate.expiryUnknown}.
                {certificate.numberWithoutClass > 0
                  ? ` Număr de certificat fără clasă declarată: n=${certificate.numberWithoutClass}.`
                  : ''}
              </p>
              <p className="tabular-nums">
                Dintre anunțurile cu clasă declarată (n={energy.declared}), verificate
                administrativ: n={energy.verifiedAmongDeclared}.
              </p>
            </div>
          </section>

          <section aria-labelledby="costuri-lunare" className="mt-10 border-t border-border pt-6">
            <h2 id="costuri-lunare" className="font-display text-2xl font-medium tracking-tight">
              Costuri lunare declarate
            </h2>
            <div className="mt-4 max-w-3xl space-y-3 text-sm leading-relaxed text-muted-foreground">
              <p>
                Întreținere + utilități, așa cum sunt declarate în anunț, separat pe monedă —
                sumele în monede diferite nu sunt amestecate și nu sunt convertite.
              </p>
              <CurrencyMedians figures={monthlyCosts.byCurrency} suffix=" / lună" />
              {monthlyCosts.missingCurrency > 0 ? (
                <p className="tabular-nums">
                  Sume declarate fără monedă, numărate dar fără mediană: n=
                  {monthlyCosts.missingCurrency}.
                </p>
              ) : null}
              {monthlyCosts.invalidAmount > 0 ? (
                <p className="tabular-nums">
                  Valori negative sau neinterpretabile, excluse: n={monthlyCosts.invalidAmount}.
                </p>
              ) : null}
              <p className="tabular-nums">
                Dintre anunțurile cu costuri lunare declarate (n={monthlyCosts.declared}),
                verificate administrativ: n={monthlyCosts.verifiedAmongDeclared}. Necunoscut la n=
                {monthlyCosts.unknown} din {monthlyCosts.denominator}.
              </p>
            </div>
          </section>

          <section aria-labelledby="comision" className="mt-10 border-t border-border pt-6">
            <h2 id="comision" className="font-display text-2xl font-medium tracking-tight">
              Comision declarat
            </h2>
            <div className="mt-4 max-w-3xl space-y-3 text-sm leading-relaxed text-muted-foreground">
              <p className="tabular-nums">
                Fără comision, declarat explicit: n={commission.none}. Comision procentual: n=
                {commission.percent.sample}
                {commission.percent.sufficient && commission.percent.medianPercent !== null
                  ? `, mediană declarată ${commission.percent.medianPercent.toLocaleString('ro-RO', { maximumFractionDigits: 2 })}%`
                  : `, eșantion insuficient pentru mediană (minim ${MIN_MEDIAN_SAMPLE})`}
                .
              </p>
              <p>Comision fix, separat pe monedă:</p>
              <CurrencyMedians figures={commission.fixedByCurrency} suffix="" />
              {commission.fixedMissingCurrency > 0 ? (
                <p className="tabular-nums">
                  Comisioane fixe declarate fără monedă, numărate dar fără mediană: n=
                  {commission.fixedMissingCurrency}.
                </p>
              ) : null}
              {commission.invalidDeclared > 0 ? (
                <p className="tabular-nums">
                  Tip de comision declarat fără valoare utilizabilă, numărat ca necunoscut: n=
                  {commission.invalidDeclared}.
                </p>
              ) : null}
              <p className="tabular-nums">
                Necunoscut la n={commission.unknown} din {commission.denominator} anunțuri
                eligibile.
              </p>
            </div>
          </section>

          <section aria-labelledby="pe-zone" className="mt-10 border-t border-border pt-6">
            <h2 id="pe-zone" className="font-display text-2xl font-medium tracking-tight">
              Acoperire pe zone
            </h2>
            {result.zones.length === 0 ? (
              <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                Niciun anunț eligibil nu are încă o zonă înregistrată, așa că nu există rânduri pe
                zone de afișat.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th scope="col" className="py-2 pr-4 font-medium">Zonă</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Anunțuri eligibile</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Clasă declarată</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Costuri lunare declarate</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Comision declarat</th>
                      <th scope="col" className="py-2 font-medium">Verificate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.zones.map((zone) => (
                      <tr key={zone.zone} className="border-b border-border/60">
                        <th scope="row" className="py-2 pr-4 font-medium">{zone.zone}</th>
                        <td className="py-2 pr-4">n={zone.eligible}</td>
                        <td className="py-2 pr-4">
                          n={zone.energy.declared} din {zone.energy.denominator} (necunoscut n=
                          {zone.energy.unknown})
                        </td>
                        <td className="py-2 pr-4">
                          n={zone.monthlyCosts.declared} din {zone.monthlyCosts.denominator}{' '}
                          (necunoscut n={zone.monthlyCosts.unknown})
                        </td>
                        <td className="py-2 pr-4">
                          n={zone.commission.declared} din {zone.commission.denominator}{' '}
                          (necunoscut n={zone.commission.unknown})
                        </td>
                        <td className="py-2">n={zone.verified}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {result.withoutZone > 0 ? (
              <p className="mt-3 text-sm tabular-nums text-muted-foreground">
                Anunțuri eligibile fără zonă înregistrată, incluse în cifrele pe platformă dar în
                niciun rând de zonă: n={result.withoutZone}.
              </p>
            ) : null}
          </section>

          <section aria-labelledby="metodologie" className="mt-10 border-t border-border pt-6">
            <h2 id="metodologie" className="font-display text-2xl font-medium tracking-tight">
              Cum sunt calculate cifrele
            </h2>
            <div className="mt-4 max-w-3xl space-y-2 text-sm leading-relaxed text-muted-foreground">
              <p>
                Doar din câmpurile declarate în anunț (clasă energetică, certificat, costuri
                lunare, comision). Ce nu este declarat este numărat ca necunoscut față de
                numitorul afișat; nu estimăm, nu completăm din descriere și nu presupunem valori.
              </p>
              <p>
                „Declarat” nu înseamnă „verificat”: verificarea administrativă este pe anunț și
                este raportată separat. Certificatele expirate sunt numărate ca expirate.
                Medianele și ponderile sunt ascunse sub eșantionul minim n={MIN_MEDIAN_SAMPLE};
                numărătorile (n=) rămân vizibile. Sumele rămân în moneda declarată, fără
                conversie.
              </p>
              <p className="tabular-nums">
                Scanarea catalogului este limitată la {catalogueLimit} anunțuri publicate. Vezi și{' '}
                <Link href="/indice-preturi" className="font-medium underline-offset-4 hover:underline">
                  indicele prețurilor pe zone
                </Link>{' '}
                și{' '}
                <Link href="/indice-chirii" className="font-medium underline-offset-4 hover:underline">
                  indicele chiriilor înregistrate
                </Link>
                .
              </p>
            </div>
          </section>
        </>
      )}
    </main>
  )
}
