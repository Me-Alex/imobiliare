import Link from 'next/link'
import {
  PRICE_DROP_BOARD_LIMIT,
  PRICE_DROP_WINDOWS,
  type PriceDropBoard,
  type PriceDropKind,
  type PriceDropSection,
} from '@/lib/price-drops'
import { formatPrice } from '@/lib/utils'

/**
 * Price-drop board page (Phase 57). Recorded drops only, in a stated
 * window, sale and rent in separate sections, sorted by percent
 * descending (disclosed). Every count is stated as n=; empty and
 * unavailable are explicit states, never filled with demo rows or
 * estimates.
 */

const KIND_LABELS: Record<PriceDropKind, string> = {
  sale: 'Vânzare',
  rent: 'Închiriere',
  other: 'Alte anunțuri',
}

function dateLabel(iso: string): string {
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return iso
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Bucharest',
  }).format(new Date(ms))
}

function percentLabel(percent: number): string {
  return `−${percent.toLocaleString('ro-RO', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`
}

function SectionTable({ section }: { section: PriceDropSection }) {
  const capped = section.totalDrops > section.drops.length
  return (
    <section aria-label={`Reduceri înregistrate — ${KIND_LABELS[section.kind]}`} className="mt-10">
      <h2 className="font-display text-2xl font-medium tracking-tight">
        {KIND_LABELS[section.kind]}
      </h2>
      <p className="mt-1 text-sm tabular-nums text-muted-foreground">
        n={section.totalDrops}{' '}
        {section.totalDrops === 1 ? 'reducere înregistrată' : 'reduceri înregistrate'} la{' '}
        {section.distinctListings}{' '}
        {section.distinctListings === 1 ? 'anunț' : 'anunțuri'}
        {capped
          ? ` · afișăm primele ${PRICE_DROP_BOARD_LIMIT} după procent`
          : ''}
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[42rem] text-left text-sm tabular-nums">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">Anunț</th>
              <th scope="col" className="py-2 pr-4 font-medium">Reducere</th>
              <th scope="col" className="py-2 pr-4 font-medium">Sumă</th>
              <th scope="col" className="py-2 pr-4 font-medium">Preț înainte → după</th>
              <th scope="col" className="py-2 font-medium">Înregistrată la</th>
            </tr>
          </thead>
          <tbody>
            {section.drops.map((drop, index) => (
              <tr
                key={`${drop.propertyId}-${drop.changedAt}-${index}`}
                className="border-b border-border/60"
              >
                <th scope="row" className="py-2 pr-4 font-medium">
                  <Link
                    href={`/proprietati/${encodeURIComponent(drop.slug)}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {drop.title}
                  </Link>
                  {drop.zone ? (
                    <span className="block text-xs font-normal text-muted-foreground">
                      {drop.zone}
                    </span>
                  ) : null}
                </th>
                <td className="py-2 pr-4 font-semibold">{percentLabel(drop.percent)}</td>
                <td className="py-2 pr-4">−{formatPrice(drop.amount, drop.currency)}</td>
                <td className="py-2 pr-4">
                  {formatPrice(drop.oldPrice, drop.currency)} →{' '}
                  {formatPrice(drop.newPrice, drop.currency)}
                </td>
                <td className="py-2">{dateLabel(drop.changedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export interface PriceDropsPageProps {
  board: PriceDropBoard
  /** History table absent/unreadable or Supabase unconfigured. */
  unavailable: boolean
  /** More in-window recordings exist beyond the bounded read. */
  truncated: boolean
  historyLimit: number
  /** Earliest recorded change on a currently published listing, or null. */
  firstRecordedChangeAt: string | null
}

export function PriceDropsPage({
  board,
  unavailable,
  truncated,
  historyLimit,
  firstRecordedChangeAt,
}: PriceDropsPageProps) {
  const otherWindow = PRICE_DROP_WINDOWS.find((days) => days !== board.windowDays) ?? 90
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
        Reduceri de preț înregistrate
      </h1>
      <p className="mt-4 max-w-3xl leading-relaxed text-muted-foreground">
        Doar reduceri reale, înregistrate pe platformă în fereastra aleasă:
        prețul nou înregistrat mai mic decât prețul anterior înregistrat, în
        aceeași monedă, la anunțuri încă publicate. Fără anunțuri
        demonstrative, fără estimări și fără reduceri deduse din prețuri
        inițiale.
      </p>

      <nav aria-label="Fereastra de timp" className="mt-6 flex flex-wrap gap-2 text-sm">
        {PRICE_DROP_WINDOWS.map((days) => {
          const active = days === board.windowDays
          return (
            <Link
              key={days}
              href={days === 30 ? '/reduceri-pret' : `/reduceri-pret?zile=${days}`}
              aria-current={active ? 'page' : undefined}
              className={
                active
                  ? 'inline-flex min-h-11 items-center rounded-full border border-foreground bg-foreground px-4 font-medium text-background'
                  : 'inline-flex min-h-11 items-center rounded-full border border-border px-4 font-medium underline-offset-4 hover:underline'
              }
            >
              Ultimele {days} de zile
            </Link>
          )
        })}
      </nav>
      <p className="mt-3 text-sm tabular-nums text-muted-foreground">
        Fereastră: {dateLabel(board.windowStart)} – {dateLabel(board.windowEnd)} (
        {board.windowDays} de zile)
        {!unavailable
          ? ` · n=${board.totalDrops} ${board.totalDrops === 1 ? 'reducere' : 'reduceri'} la ${board.distinctListings} ${board.distinctListings === 1 ? 'anunț' : 'anunțuri'}, din ${board.changesInWindow} ${board.changesInWindow === 1 ? 'schimbare de preț înregistrată' : 'schimbări de preț înregistrate'} în fereastră`
          : ''}
        {!unavailable && board.excludedCurrencySwitch > 0
          ? ` · ${board.excludedCurrencySwitch} ${board.excludedCurrencySwitch === 1 ? 'schimbare exclusă' : 'schimbări excluse'} pentru că moneda s-a schimbat odată cu prețul`
          : ''}
        {truncated
          ? ` · citirea e mărginită la cele mai recente ${historyLimit} înregistrări din fereastră, deci pot exista reduceri mai vechi în fereastră neincluse`
          : ''}
      </p>

      {unavailable ? (
        <div className="mt-10 rounded-lg border border-dashed border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            Istoricul de prețuri nu este încă disponibil în baza de date, așa
            că nu putem arăta încă nicio reducere înregistrată. Nu înlocuim
            lipsa înregistrărilor cu anunțuri demonstrative sau estimări.
          </p>
        </div>
      ) : board.totalDrops === 0 ? (
        <div className="mt-10 rounded-lg border border-dashed border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            {board.changesInWindow === 0
              ? `Nicio schimbare de preț nu a fost înregistrată la anunțurile publicate în ultimele ${board.windowDays} de zile, deci nu există nicio reducere de arătat în această fereastră.`
              : `În ultimele ${board.windowDays} de zile au fost înregistrate ${board.changesInWindow} ${board.changesInWindow === 1 ? 'schimbare de preț' : 'schimbări de preț'} la anunțurile publicate, dar niciuna nu a fost o reducere în aceeași monedă.`}
          </p>
          <p className="mt-3">
            <Link
              href={otherWindow === 30 ? '/reduceri-pret' : `/reduceri-pret?zile=${otherWindow}`}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Vezi ultimele {otherWindow} de zile
            </Link>{' '}
            sau{' '}
            <Link
              href="/proprietati"
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              anunțurile publicate acum
            </Link>
            .
          </p>
        </div>
      ) : (
        board.sections.map((section) => (
          <SectionTable key={section.kind} section={section} />
        ))
      )}

      <section aria-labelledby="metodologie-reduceri" className="mt-12 border-t border-border pt-6">
        <h2
          id="metodologie-reduceri"
          className="font-display text-2xl font-medium tracking-tight"
        >
          Metodologie
        </h2>
        <ul className="mt-4 max-w-3xl list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>
            Sursa unică: istoricul de prețuri scris automat la fiecare
            modificare de preț a unui anunț. O reducere este o schimbare
            înregistrată în fereastra aleasă, cu prețul nou mai mic decât cel
            anterior, în aceeași monedă. Schimbările în care moneda s-a
            schimbat odată cu prețul sunt excluse: diferența numerică între
            monede nu este o reducere.
          </li>
          <li>
            Prețurile inițiale nu sunt reduceri și sunt excluse întotdeauna.
            Pentru anunțurile mai vechi decât înregistrarea, prețul inițial
            păstrat este cel de la pornirea înregistrării, dar datat la
            crearea anunțului — a-l trata ca reducere ar inventa istorie.
          </li>
          <li>
            Înregistrarea schimbărilor a început odată cu activarea
            istoricului pe platformă; schimbările anterioare nu sunt
            cunoscute și nu sunt estimate.
            {firstRecordedChangeAt
              ? ` Cea mai veche schimbare înregistrată la un anunț publicat acum datează din ${dateLabel(firstRecordedChangeAt)} — este cea mai veche înregistrare rămasă vizibilă, nu neapărat data activării.`
              : ' Până acum nu există nicio schimbare de preț înregistrată la anunțurile publicate.'}
          </li>
          <li>
            Fiecare rând este o reducere înregistrată; un anunț redus de mai
            multe ori în fereastră apare de mai multe ori, iar n=-ul de
            reduceri și numărul de anunțuri distincte sunt arătate separat.
            Vânzarea și închirierea sunt secțiuni separate. În fiecare
            secțiune ordonarea este după procentul reducerii, descrescător,
            iar la egalitate cele mai recente reduceri sunt primele.
          </li>
          <li>
            Prețul „după” este prețul înregistrat la momentul reducerii, nu
            neapărat prețul de azi: anunțul poate fi fost modificat din nou
            între timp. Intră doar anunțurile încă publicate; cele
            demonstrative nu intră niciodată.
          </li>
        </ul>
        <p className="mt-4 text-sm">
          <Link href="/indice-preturi" className="font-medium underline-offset-4 hover:underline">
            Vezi indicele prețurilor pe zone
          </Link>{' '}
          <span className="text-muted-foreground">
            — aceeași sursă înregistrată, ca evoluție lunară cu n= la fiecare punct.
          </span>
        </p>
      </section>
    </main>
  )
}
