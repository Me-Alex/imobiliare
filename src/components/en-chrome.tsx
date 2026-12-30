import Link from 'next/link'
import { LanguageSwitcher } from '@/components/language-switcher'
import { t } from '@/lib/i18n'
import type { Property } from '@/lib/types'
import { formatPrice } from '@/lib/utils'

/**
 * Read-only English chrome (Phase 9 slice 2): header, footer and the
 * listing index used by /en, /en/properties and /en/properties/[slug].
 * Listing titles/descriptions stay Romanian and are labelled as such —
 * nothing here machine-translates listing content.
 */

export function EnHeader({ path }: { path: string }) {
  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/en" className="flex items-center gap-2" aria-label="HQS Imobiliare — Home">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-foreground font-display text-[13px] font-semibold tracking-wide text-background" aria-hidden="true">
            HQS
          </span>
          <span className="leading-none">
            <span className="block font-display text-lg font-semibold tracking-tight sm:text-xl">Imobiliare</span>
            <span className="mt-0.5 hidden text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground sm:block">
              Bucharest
            </span>
          </span>
        </Link>
        <nav aria-label={t('en', 'nav.mainLabel')} className="flex items-center gap-1">
          <Link href="/en" className="rounded-md px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground">
            {t('en', 'nav.home')}
          </Link>
          <Link href="/en/properties" className="rounded-md px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground">
            {t('en', 'nav.properties')}
          </Link>
          <Link href="/en/zones" className="hidden rounded-md px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground sm:block">
            {t('en', 'nav.zones')}
          </Link>
          <Link href="/en/calculator" className="hidden rounded-md px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground md:block">
            {t('en', 'nav.calculator')}
          </Link>
          <Link href="/en/guides" className="hidden rounded-md px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground lg:block">
            {t('en', 'nav.guides')}
          </Link>
          <Link href="/" hrefLang="ro" className="hidden rounded-md px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground sm:block">
            {t('en', 'nav.romanianSite')}
          </Link>
          <LanguageSwitcher locale="en" path={path} className="ml-2" />
        </nav>
      </div>
    </header>
  )
}

export function EnFooter() {
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <p className="text-sm leading-relaxed text-muted-foreground">{t('en', 'footer.note')}</p>
        <p className="mt-2 text-xs text-muted-foreground">{t('en', 'footer.rights')}</p>
      </div>
    </footer>
  )
}

export function EnListingIndex({
  properties,
  isDemo,
  heading,
}: {
  properties: Property[]
  isDemo: boolean
  heading: string
}) {
  if (properties.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('en', 'catalog.empty')}</p>
  }
  return (
    <div>
      {isDemo ? (
        <p className="mb-4 text-sm text-muted-foreground">{t('en', 'catalog.demoNote')}</p>
      ) : null}
      <p className="mb-4 text-xs leading-relaxed text-muted-foreground">
        {t('en', 'content.listingLanguageNote')}
      </p>
      <ul aria-label={heading} className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {properties.map((property) => (
          <li key={property.slug} className="border-b border-border/60 pb-3">
            <Link href={`/en/properties/${property.slug}`} className="font-medium hover:underline">
              <span lang="ro">{property.title}</span>
            </Link>
            <p className="mt-1 text-sm text-muted-foreground tabular-nums">
              <span lang="ro">{property.zone}</span>, {property.city} · {property.areaSqm} m²
              {property.rooms ? ` · ${property.rooms} ${t('en', 'catalog.rooms')}` : ''} ·{' '}
              {formatPrice(property.price, property.currency)}
              {property.isDemo ? ' · Demo' : ''}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}
