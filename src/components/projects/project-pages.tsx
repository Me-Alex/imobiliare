import Link from 'next/link'
import type { ProjectGroup, ProjectPriceStats } from '@/lib/projects'
import { formatPrice } from '@/lib/utils'

/**
 * Project pages (Phase 31): groups of real published listings that
 * declare the same project name. Every figure carries its n=; below
 * the median floor the page says the sample is insufficient instead of
 * printing a number. Demo listings never reach this component
 * (groupListingsByProject excludes them), so there is no demo state to
 * label here — an empty index is the honest absence state.
 */

function listingWord(count: number): string {
  return count === 1 ? 'anunț publicat' : 'anunțuri publicate'
}

function developerLine(group: ProjectGroup): string {
  if (group.developers.length === 0) {
    return 'Dezvoltator: nedeclarat în anunțuri'
  }
  const parts = group.developers.map((d) => `${d.label} (n=${d.count})`)
  return `Dezvoltator declarat: ${parts.join(' · ')} — declarat în ${group.developerDeclaredCount} din ${group.listingCount} anunțuri`
}

function StatsBlock({ title, stats, perMonth }: {
  title: string
  stats: ProjectPriceStats
  perMonth?: boolean
}) {
  if (stats.sample === 0) return null
  return (
    <div className="border-t border-border pt-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      {stats.medianPrice === null ? (
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Eșantion insuficient pentru o mediană (n={stats.sample} anunțuri în EUR;
          minim 3). Prețurile individuale sunt în lista de anunțuri de mai jos.
        </p>
      ) : (
        <p className="mt-2 text-sm leading-relaxed tabular-nums text-muted-foreground">
          Preț median {formatPrice(Math.round(stats.medianPrice), 'EUR')}
          {perMonth ? ' / lună' : ''} (n={stats.sample})
          {stats.priceMin !== null && stats.priceMax !== null
            ? ` · interval ${formatPrice(stats.priceMin, 'EUR')} – ${formatPrice(stats.priceMax, 'EUR')}`
            : ''}
          {stats.medianPricePerSqm !== null
            ? ` · mediană ${formatPrice(Math.round(stats.medianPricePerSqm), 'EUR')}/m² (n=${stats.pricePerSqmSample})`
            : ` · €/m²: eșantion insuficient (n=${stats.pricePerSqmSample})`}
        </p>
      )}
    </div>
  )
}

export function ProjectsIndex({ groups }: { groups: ProjectGroup[] }) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
        Proiecte și ansambluri rezidențiale
      </h1>
      <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">
        Fiecare proiect de mai jos grupează anunțuri reale publicate care declară
        același nume de proiect. Nu inventăm proiecte și nu deducem ansamblul din
        titlul sau descrierea anunțului: fără declarația publicatorului, anunțul
        nu apare aici. Cifrele sunt calculate din anunțurile grupate, cu mărimea
        eșantionului (n=) afișată.
      </p>
      {groups.length === 0 ? (
        <div className="mt-10 rounded-lg border border-dashed border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            Niciun anunț publicat nu declară încă un proiect, așa că nu există
            nicio pagină de proiect de afișat. Publicatorii pot completa numele
            proiectului, clădirea/faza și dezvoltatorul în datele de
            transparență ale anunțului; gruparea apare automat după publicare.
          </p>
          <p className="mt-3">
            <Link href="/proprietati" className="font-medium text-foreground underline-offset-4 hover:underline">
              Vezi toate proprietățile publicate
            </Link>
          </p>
        </div>
      ) : (
        <ul aria-label="Proiecte cu anunțuri publicate" className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((group) => (
            <li key={group.slug} className="border-t border-border pt-5">
              <Link
                href={`/proiecte/${group.slug}`}
                className="font-display text-lg font-medium tracking-tight hover:underline"
              >
                {group.name}
              </Link>
              <p className="mt-1 text-sm text-muted-foreground">
                {group.zones.map((z) => z.label).join(', ') || group.city}
                {group.city ? ` · ${group.city}` : ''}
              </p>
              <p className="mt-2 text-sm tabular-nums text-muted-foreground">
                {group.listingCount} {listingWord(group.listingCount)}
                {group.saleCount ? ` · ${group.saleCount} de vânzare` : ''}
                {group.rentCount ? ` · ${group.rentCount} de închiriat` : ''}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">{developerLine(group)}</p>
              {group.yearBuilt ? (
                <p className="mt-1 text-sm tabular-nums text-muted-foreground">
                  An construcție declarat:{' '}
                  {group.yearBuilt.min === group.yearBuilt.max
                    ? group.yearBuilt.min
                    : `${group.yearBuilt.min}–${group.yearBuilt.max}`}{' '}
                  (n={group.yearBuilt.sample})
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

export function ProjectDetail({ group }: { group: ProjectGroup }) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <p className="text-sm text-muted-foreground">
        <Link href="/proiecte" className="underline-offset-4 hover:underline">
          Proiecte
        </Link>{' '}
        / {group.name}
      </p>
      <h1 className="mt-6 font-display text-3xl font-medium tracking-tight sm:text-4xl">
        {group.name}
      </h1>
      <p className="mt-3 max-w-2xl leading-relaxed text-muted-foreground">
        {group.listingCount} {listingWord(group.listingCount)} declară acest
        proiect
        {group.zones.length
          ? ` în ${group.zones.map((z) => `${z.label} (n=${z.count})`).join(', ')}`
          : ''}
        {group.city ? `, ${group.city}` : ''}. Numele proiectului, clădirea și
        dezvoltatorul sunt declarate de publicatori, nu verificate de platformă
        decât unde anunțul însuși poartă marcajul „Verificat”.
      </p>
      <dl className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <div className="border-t border-border pt-4">
          <dt className="text-sm font-semibold">Dezvoltator</dt>
          <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {developerLine(group)}
          </dd>
        </div>
        <div className="border-t border-border pt-4">
          <dt className="text-sm font-semibold">Clădiri / faze declarate</dt>
          <dd className="mt-2 text-sm leading-relaxed tabular-nums text-muted-foreground">
            {group.buildings.length
              ? group.buildings.map((b) => `${b.label} (n=${b.count})`).join(' · ')
              : 'Nicio clădire sau fază nu este declarată în anunțuri.'}
          </dd>
        </div>
        <div className="border-t border-border pt-4">
          <dt className="text-sm font-semibold">An construcție declarat</dt>
          <dd className="mt-2 text-sm leading-relaxed tabular-nums text-muted-foreground">
            {group.yearBuilt
              ? `${group.yearBuilt.min === group.yearBuilt.max ? group.yearBuilt.min : `${group.yearBuilt.min}–${group.yearBuilt.max}`} (n=${group.yearBuilt.sample} din ${group.listingCount})`
              : 'Niciun anunț nu publică anul construcției.'}
          </dd>
        </div>
        <StatsBlock title="Vânzare" stats={group.saleStats} />
        <StatsBlock title="Închiriere" stats={group.rentStats} perMonth />
      </dl>

      <h2 className="mt-12 font-display text-2xl font-medium tracking-tight">
        Anunțuri în {group.name}
      </h2>
      <ul aria-label={`Anunțuri în ${group.name}`} className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {group.listings.map((listing) => (
          <li key={listing.id} className="border-b border-border/60 pb-3">
            <Link href={`/proprietati/${listing.slug}`} className="font-medium hover:underline">
              {listing.title}
            </Link>
            <p className="mt-1 text-sm tabular-nums text-muted-foreground">
              {listing.zone}, {listing.city} · {listing.areaSqm} m²
              {listing.rooms ? ` · ${listing.rooms} camere` : ''} ·{' '}
              {formatPrice(listing.price, listing.currency)}
              {listing.buildingName ? ` · clădirea ${listing.buildingName}` : ''}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-xs leading-relaxed text-muted-foreground">
        Gruparea și cifrele sunt calculate din anunțurile publicate încărcate
        pentru această pagină; anunțurile demonstrative sunt excluse.
      </p>
    </main>
  )
}
