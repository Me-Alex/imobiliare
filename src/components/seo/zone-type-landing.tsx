import Link from 'next/link'
import { EnFooter, EnHeader, EnListingIndex } from '@/components/en-chrome'
import { ServerListingIndex } from '@/components/seo/server-index'
import {
  MIN_ZONE_TYPE_LISTINGS,
  enZoneTypePath,
  zoneTypePath,
  type ZoneTypeCombo,
} from '@/lib/programmatic-seo'
import { formatPrice } from '@/lib/utils'

/**
 * Zone+type landing body (Phase 18), RO and EN variants of one combo.
 * Eligible combos show computed medians with n= and the real listings.
 * Ineligible combos render an explicit insufficient-data state (the
 * route sets noindex and the combo is absent from sitemap/internal
 * links): real count, demo-excluded count and the threshold, plus any
 * real listings that do exist — no invented copy or figures.
 */

function eurPerSqm(value: number, locale: 'ro' | 'en'): string {
  return `${Math.round(value).toLocaleString(locale === 'en' ? 'en-GB' : 'ro-RO')} €/m²`
}

export function ZoneTypeLanding({
  combo,
  siblings,
  locale,
}: {
  combo: ZoneTypeCombo
  /** Other qualifying combos in the same zone (internal links). */
  siblings: ZoneTypeCombo[]
  locale: 'ro' | 'en'
}) {
  const en = locale === 'en'
  const heading = en
    ? `${combo.def.enPlural} in ${combo.zone.name}, Bucharest`
    : `${combo.def.roPlural} în ${combo.zone.name}, București`
  const zoneHref = en ? `/en/zones/${combo.zone.slug}` : `/zone/${combo.zone.slug}`
  const insufficient = (n: number) =>
    en ? `Insufficient data (n=${n})` : `Date insuficiente (n=${n})`

  const body = (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <p className="text-sm text-muted-foreground">
        <Link href={zoneHref} className="underline-offset-4 hover:underline">
          {en ? `← ${combo.zone.name} zone` : `← Zona ${combo.zone.name}`}
        </Link>
      </p>
      <h1 className="mt-4 font-display text-3xl font-medium tracking-tight sm:text-4xl">
        {heading}
      </h1>

      {combo.eligible ? (
        <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">
          {en
            ? `${combo.realCount} real published listings in this category (${combo.saleCount} sale · ${combo.rentCount} rent). Figures below are computed from these listings only.`
            : `${combo.realCount} anunțuri reale publicate în această categorie (${combo.saleCount} vânzare · ${combo.rentCount} închiriere). Cifrele de mai jos sunt calculate doar din aceste anunțuri.`}
        </p>
      ) : (
        <div className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">
          <p>
            {en
              ? `Not enough real published listings yet for a credible page in this category: n=${combo.realCount}, minimum ${MIN_ZONE_TYPE_LISTINGS}. This page is not indexed and no median is shown.`
              : `Încă nu sunt suficiente anunțuri reale publicate pentru o pagină credibilă în această categorie: n=${combo.realCount}, minim ${MIN_ZONE_TYPE_LISTINGS}. Pagina nu este indexată și nu afișează nicio mediană.`}
          </p>
          {combo.demoExcluded > 0 && (
            <p className="mt-2 text-sm">
              {en
                ? `${combo.demoExcluded} demo listing(s) in this category were excluded from the count.`
                : `${combo.demoExcluded} anunț(uri) demonstrative din această categorie au fost excluse din numărătoare.`}
            </p>
          )}
          <p className="mt-4 text-sm">
            <Link href={zoneHref} className="font-medium text-primary underline-offset-4 hover:underline">
              {en ? `See the ${combo.zone.name} zone page` : `Vezi pagina zonei ${combo.zone.name}`}
            </Link>
            {' · '}
            <Link
              href={en ? '/en/properties' : '/proprietati'}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {en ? 'All properties' : 'Toate proprietățile'}
            </Link>
          </p>
        </div>
      )}

      <dl className="mt-8 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {en ? 'Real listings' : 'Anunțuri reale'}
          </dt>
          <dd className="mt-1 text-lg tabular-nums">
            {combo.realCount} ({combo.saleCount} {en ? 'sale' : 'vânzare'} · {combo.rentCount}{' '}
            {en ? 'rent' : 'închiriere'})
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {en ? 'Median sale €/m²' : 'Mediană vânzări €/m²'}
          </dt>
          <dd className="mt-1 text-lg tabular-nums">
            {combo.medianSalePricePerSqm !== null
              ? `${eurPerSqm(combo.medianSalePricePerSqm, locale)} (n=${combo.saleSample})`
              : insufficient(combo.saleSample)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {en ? 'Median sale price' : 'Preț median vânzare'}
          </dt>
          <dd className="mt-1 text-lg tabular-nums">
            {combo.medianSalePrice !== null
              ? `${formatPrice(combo.medianSalePrice, 'EUR')} (n=${combo.saleSample})`
              : insufficient(combo.saleSample)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {en ? 'Median rent' : 'Chirie mediană'}
          </dt>
          <dd className="mt-1 text-lg tabular-nums">
            {combo.medianRent !== null
              ? `${formatPrice(combo.medianRent, 'EUR')}${en ? '/month' : '/lună'} (n=${combo.rentSample})`
              : insufficient(combo.rentSample)}
          </dd>
        </div>
      </dl>

      {combo.listings.length > 0 && (
        <section aria-labelledby="zone-type-listings" className="mt-12 border-t border-border pt-8">
          <h2 id="zone-type-listings" className="font-display text-2xl font-medium tracking-tight">
            {en ? 'Listings' : 'Anunțuri'} (n={combo.realCount})
          </h2>
          <div className="mt-5">
            {en ? (
              <EnListingIndex properties={combo.listings} isDemo={false} heading={heading} />
            ) : (
              <ServerListingIndex properties={combo.listings} isDemo={false} heading={heading} />
            )}
          </div>
        </section>
      )}

      <ZoneTypeLinks combos={siblings} locale={locale} zoneName={combo.zone.name} />
    </main>
  )

  if (!en) return body
  return (
    <div lang="en">
      <EnHeader path={enZoneTypePath(combo.zone.slug, combo.def.segment)} />
      {body}
      <EnFooter />
    </div>
  )
}

/**
 * Internal links to qualifying combos only — callers pass eligible
 * combos; ineligible ones are filtered again here defensively so a
 * thin page can never be linked as if it were indexable.
 */
export function ZoneTypeLinks({
  combos,
  locale,
  zoneName,
}: {
  combos: ZoneTypeCombo[]
  locale: 'ro' | 'en'
  zoneName: string
}) {
  const eligible = combos.filter((combo) => combo.eligible)
  if (eligible.length === 0) return null
  const en = locale === 'en'
  return (
    <nav
      aria-label={
        en ? `Categories with enough listings in ${zoneName}` : `Categorii cu suficiente anunțuri în ${zoneName}`
      }
      className="mt-12 border-t border-border pt-8"
    >
      <h2 className="font-display text-2xl font-medium tracking-tight">
        {en ? `More in ${zoneName}` : `Mai mult în ${zoneName}`}
      </h2>
      <ul className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {eligible.map((combo) => (
          <li key={combo.def.segment} className="border-b border-border/60 pb-3">
            <Link
              href={
                en
                  ? enZoneTypePath(combo.zone.slug, combo.def.segment)
                  : zoneTypePath(combo.zone.slug, combo.def.segment)
              }
              className="font-medium hover:underline"
            >
              {en
                ? `${combo.def.enPlural} in ${combo.zone.name}`
                : `${combo.def.roPlural} în ${combo.zone.name}`}
            </Link>
            <p className="mt-1 text-sm text-muted-foreground tabular-nums">
              n={combo.realCount}
              {combo.medianSalePricePerSqm !== null
                ? ` · ${eurPerSqm(combo.medianSalePricePerSqm, locale)} (n=${combo.saleSample})`
                : ''}
            </p>
          </li>
        ))}
      </ul>
    </nav>
  )
}
